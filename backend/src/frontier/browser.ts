import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Browser, BrowserContext, Page, Request, Response } from "playwright";
import { config } from "../config.js";
import { extractEmbeddedJson } from "./parse.js";

const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const DEBUG_DIR = path.join(REPO_ROOT, "data", "debug");

export class BlockedError extends Error {}
/** Frontier refuses a session (HTTP 406) after a handful of searches; a fresh session works again. */
export class SessionRefusedError extends BlockedError {}
export class AbortedError extends Error {}

export interface FetchOptions {
  /** Abort before starting if the caller no longer needs the result. */
  signal?: AbortSignal;
  /** Called when a tab actually starts loading this route. */
  onStart?: () => void;
}

export function buildSearchUrl(origin: string, destination: string, date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const dateLong = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  return config.searchUrlTemplate
    .replaceAll("{origin}", origin)
    .replaceAll("{destination}", destination)
    .replaceAll("{date}", date)
    .replaceAll("{dateLong}", encodeURIComponent(dateLong));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Cookies that hold one Frontier search session; each tab must have its own or searches overwrite each other. */
const SESSION_COOKIES = /^(ASP\.NET_SessionId|dotrez|__RequestVerificationToken|prod_traffic_routing)$/i;

/** Analytics/ads hosts Frontier's pages load that we never need. */
const TRACKERS =
  /(google-analytics|googletagmanager|doubleclick|googleadservices|facebook|tiktok|bing\.com|pinterest|redditstatic|reddit\.com|fullstory|wisepops|quantummetric|mpeasylink|hotjar|clarity\.ms|demdex|adobedtm|omtrdc|yahoo|criteo|snapchat|twitter|linkedin|tealium|optimizely|medallia|qualtrics|onetrust|cookielaw|newrelic|nr-data)/i;

/** Images, fonts, media and trackers slow page loads and aren't needed to read fares. */
function isHeavy(req: Request) {
  const type = req.resourceType();
  if (type === "image" || type === "media" || type === "font") return true;
  return TRACKERS.test(new URL(req.url()).hostname);
}

type StorageState = Awaited<ReturnType<BrowserContext["storageState"]>>;

/**
 * One Chrome with a small pool of workers. Each worker is its own browser context (separate cookies, so
 * its own Frontier session) with one reused hidden tab. Up to SEARCH_CONCURRENCY routes load at once.
 * Non-session cookies (e.g. the bot-check pass) are saved to disk and shared with every worker.
 */
class FrontierBrowser {
  private browser: Browser | null = null;
  private starting: Promise<Browser> | null = null;
  private idle: Page[] = [];
  private workerCount = 0;
  private waiters: Array<(p: Page | null) => void> = [];
  private startGate: Promise<void> = Promise.resolve();
  private lastStartAt = 0;
  private stateFile = path.resolve(REPO_ROOT, config.browserProfileDir, "shared-cookies.json");
  /** Current mode; starts as configured, falls back from headless to hidden if Frontier refuses headless. */
  private mode = config.browserMode;
  private switching: Promise<void> | null = null;
  private userAgent: string | null = null;

  private async getBrowser(): Promise<Browser> {
    if (this.browser) return this.browser;
    if (!this.starting) {
      this.starting = (async () => {
        const { chromium } = await import("playwright");
        const browser = await chromium.launch({
          channel: config.browserExecutablePath ? undefined : config.browserChannel || undefined,
          executablePath: config.browserExecutablePath,
          headless: this.mode === "headless",
          args: [
            "--disable-blink-features=AutomationControlled",
            // Keep pages running normally while their windows are minimized.
            "--disable-background-timer-throttling",
            "--disable-backgrounding-occluded-windows",
            "--disable-renderer-backgrounding",
            ...(this.mode === "hidden" ? ["--window-position=-2400,-2400"] : []),
          ],
          ignoreDefaultArgs: ["--enable-automation"],
        });
        browser.on("disconnected", () => {
          this.browser = null;
          this.starting = null;
          this.idle = [];
          this.workerCount = 0;
        });
        // Headless Chrome announces itself as "HeadlessChrome"; present a normal Chrome identity instead.
        const major = browser.version().split(".")[0];
        this.userAgent = config.userAgent.replace(/Chrome\/[\d.]+/, `Chrome/${major}.0.0.0`);
        this.browser = browser;
        return browser;
      })().catch((err) => {
        this.starting = null;
        throw err;
      });
    }
    return this.starting;
  }

  private async loadSharedState(): Promise<StorageState | undefined> {
    try {
      const state = JSON.parse(await readFile(this.stateFile, "utf8")) as StorageState;
      return { cookies: state.cookies.filter((c) => !SESSION_COOKIES.test(c.name)), origins: [] };
    } catch {
      return undefined;
    }
  }

  /** Save non-session cookies (bot-check pass, etc.) so new workers and restarts reuse them. */
  private async saveSharedState(page: Page) {
    try {
      const state = await page.context().storageState();
      const cookies = state.cookies.filter((c) => !SESSION_COOKIES.test(c.name));
      await mkdir(path.dirname(this.stateFile), { recursive: true });
      await writeFile(this.stateFile, JSON.stringify({ cookies, origins: [] }, null, 2));
    } catch {
      /* best-effort */
    }
  }

  /** Searches done by each worker's current session. */
  private uses = new WeakMap<Page, number>();

  /** A new worker: its own browser context (fresh Frontier session) with one hidden tab. */
  private async createWorkerPage(browser: Browser): Promise<Page> {
    const ctx = await browser.newContext({
      storageState: await this.loadSharedState(),
      userAgent: this.userAgent ?? undefined,
      viewport: { width: 1280, height: 900 },
      locale: "en-US",
      timezoneId: "America/New_York",
    });
    if (config.lightPages) await ctx.route("**/*", (route) => (isHeavy(route.request()) ? route.abort() : route.continue()));
    const p = await ctx.newPage();
    await this.fixClientHints(p);
    await this.setWindow(p, "hidden");
    return p;
  }

  /** Get a free worker tab, creating a new worker if the pool isn't full, else wait for one. */
  private async acquirePage(): Promise<Page> {
    const browser = await this.getBrowser();
    while (this.idle.length) {
      const p = this.idle.pop()!;
      if (!p.isClosed()) return p;
      this.workerCount = Math.max(0, this.workerCount - 1);
    }
    if (this.workerCount < Math.max(1, config.searchConcurrency)) {
      this.workerCount++;
      try {
        return await this.createWorkerPage(browser);
      } catch (err) {
        this.workerCount--;
        throw err;
      }
    }
    const p = await new Promise<Page | null>((resolve) => this.waiters.push(resolve));
    return p ?? this.acquirePage(); // null = that worker retired; get or create another
  }

  /**
   * Return a worker to the pool. Its session is retired (context closed, a fresh one made on demand)
   * when asked, or once it has done SEARCHES_PER_SESSION searches, before Frontier starts refusing it.
   */
  private releasePage(p: Page, retire = false) {
    const worn = (this.uses.get(p) ?? 0) >= Math.max(1, config.searchesPerSession);
    if (p.isClosed() || retire || worn) {
      if (!p.isClosed()) void p.context().close().catch(() => undefined);
      this.workerCount = Math.max(0, this.workerCount - 1);
      this.waiters.shift()?.(null);
      return;
    }
    const next = this.waiters.shift();
    if (next) next(p);
    else this.idle.push(p);
  }

  /**
   * Fetch several small JSON endpoints on booking.flyfrontier.com from inside a real browser tab
   * (so cookies and bot protection behave like a normal visit). Returns null for any that fail.
   */
  async fetchJsonBatch(paths: string[]): Promise<Array<unknown | null>> {
    if (!paths.length) return [];
    const page = await this.acquirePage();
    try {
      const base = new URL(config.frontierBaseUrl).origin;
      await page.goto(`${base}/Resource/GetMarkets`, { waitUntil: "domcontentloaded", timeout: config.pageTimeoutMs });
      // Passed as a string: tsx/esbuild would otherwise inject helpers that don't exist in the page.
      const script = `(async (list) => {
        const out = new Array(list.length).fill(null);
        let next = 0;
        const worker = async () => {
          while (next < list.length) {
            const i = next++;
            try {
              const r = await fetch(list[i], { headers: { accept: "application/json" } });
              out[i] = r.ok ? await r.json() : null;
            } catch (e) {
              out[i] = null;
            }
            // Gentle pace: bursts of calls get the whole IP refused (HTTP 406) for a while.
            await new Promise((res) => setTimeout(res, 300 + Math.random() * 300));
          }
        };
        await Promise.all(Array.from({ length: 2 }, worker));
        return out;
      })(${JSON.stringify(paths)})`;
      return (await page.evaluate(script)) as Array<unknown | null>;
    } finally {
      // Calendar lookups use up a session's allowance, so never reuse this one for searches.
      this.releasePage(page, true);
    }
  }

  /** Space out the moments searches start, so Frontier sees a human-ish pace even with several tabs. */
  private waitForStartSlot(): Promise<void> {
    const slot = this.startGate.then(async () => {
      const gap = config.minDelayMs + Math.random() * (config.maxDelayMs - config.minDelayMs);
      const wait = this.lastStartAt + gap - Date.now();
      if (wait > 0) await sleep(wait);
      this.lastStartAt = Date.now();
    });
    this.startGate = slot.catch(() => undefined);
    return slot;
  }

  /** Load Frontier's search page for one route in a hidden tab and return the fare JSON the page loads. */
  async fetchRoute(origin: string, destination: string, date: string, opts: FetchOptions = {}): Promise<unknown> {
    const modeAtStart = this.mode;
    try {
      return await this.fetchRouteOnce(origin, destination, date, opts);
    } catch (err) {
      if (err instanceof AbortedError) throw err;
      const retryOpts = { ...opts, onStart: undefined };
      // Session worn out: that worker was retired, so a retry gets a fresh session.
      if (err instanceof SessionRefusedError) {
        // Frontier is throttling: give it a moment, then retry in a fresh session.
        await sleep(config.refusedRetryDelayMs * (0.75 + Math.random() * 0.5));
        if (opts.signal?.aborted) throw new AbortedError("Search was stopped.");
        return this.fetchRouteOnce(origin, destination, date, retryOpts);
      }
      // A bot check in headless (or this tab died because we were switching): retry once with real windows.
      if (modeAtStart === "headless" && (err instanceof BlockedError || this.mode !== modeAtStart)) {
        await this.fallBackToHidden();
        return this.fetchRouteOnce(origin, destination, date, retryOpts);
      }
      throw err;
    }
  }

  private async fetchRouteOnce(origin: string, destination: string, date: string, opts: FetchOptions): Promise<unknown> {
    const page = await this.acquirePage();
    let refused = false;
    try {
      await this.waitForStartSlot();
      if (opts.signal?.aborted) throw new AbortedError("Search was stopped.");
      opts.onStart?.();
      this.uses.set(page, (this.uses.get(page) ?? 0) + 1);
      try {
        const json = (await this.loadViaFetch(page, origin, destination, date)) ?? (await this.loadAndCapture(page, origin, destination, date));
        await this.saveSharedState(page);
        return json;
      } catch (err) {
        refused = err instanceof SessionRefusedError;
        if (!refused) await this.capture(page, `${origin}-${destination}-${date}`).catch(() => undefined);
        throw err;
      } finally {
        await this.setWindow(page, "hidden");
        // Stay on Frontier's page: later routes in this session are fetched from it directly.
      }
    } finally {
      this.releasePage(page, refused);
    }
  }

  /**
   * Fast path: from a tab that's already on Frontier's site, download the search result with fetch()
   * instead of loading the whole page. The HTML embeds the search data; Frontier's own
   * GetLowFareAvailability call turns it into the fare list (the same JSON the page would load).
   * ~1 s per route versus ~6 s+ for a full page. Returns undefined to fall back to a full page load.
   */
  private async loadViaFetch(page: Page, origin: string, destination: string, date: string): Promise<unknown | undefined> {
    const base = new URL(config.frontierBaseUrl).origin;
    if (!page.url().startsWith(base)) return undefined;
    const url = buildSearchUrl(origin, destination, date);
    // Passed as a string: tsx/esbuild would otherwise inject helpers that don't exist in the page.
    const script = `(async (url) => {
      const r = await fetch(url, { credentials: "include" });
      if (r.status === 403 || r.status === 406) return { refused: r.status };
      const html = await r.text();
      if (/captcha-delivery|geo\\.captcha/i.test(html)) return { challenge: true };
      const key = 'nca.createObject("flightSelectSearch",';
      const at = html.indexOf(key);
      if (at < 0) return { missing: true };
      const start = html.indexOf("{", at + key.length);
      let depth = 0, k = start, inStr = false, esc = false;
      for (; k < html.length; k++) {
        const ch = html[k];
        if (inStr) { if (esc) esc = false; else if (ch === "\\\\") esc = true; else if (ch === '"') inStr = false; continue; }
        if (ch === '"') inStr = true;
        else if (ch === "{") depth++;
        else if (ch === "}" && --depth === 0) break;
      }
      let cfg;
      try { cfg = JSON.parse(html.slice(start, k + 1)); } catch (e) { return { missing: true }; }
      const fd = cfg.flightData;
      if (!fd) return { missing: true };
      if (!fd.journeys || !fd.journeys.length) return { noFlights: true, origin: fd.originOne, destination: fd.destinationOne };
      const tm = html.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/);
      if (!tm) return { missing: true };
      const body = new URLSearchParams({ jsonString: JSON.stringify(fd), __RequestVerificationToken: tm[1] });
      const lf = await fetch("/Flight/GetLowFareAvailability", {
        method: "POST", body, credentials: "include",
        headers: { "X-Requested-With": "XMLHttpRequest", accept: "application/json" },
      });
      if (lf.status === 403 || lf.status === 406) return { refused: lf.status };
      if (!lf.ok) return { missing: true };
      return { json: await lf.json() };
    })(${JSON.stringify(url)})`;
    let res: { refused?: number; challenge?: boolean; missing?: boolean; noFlights?: boolean; json?: unknown };
    try {
      res = (await page.evaluate(script)) as typeof res;
    } catch {
      return undefined; // page navigated or crashed: use the full page load
    }
    if (res.refused) throw new SessionRefusedError(`Frontier refused the search (HTTP ${res.refused}).`);
    if (res.noFlights) return { flights: [] };
    if (res.json !== undefined) return res.json;
    return undefined; // bot check or unexpected page: the full load handles both
  }

  private async loadAndCapture(page: Page, origin: string, destination: string, date: string) {
    const url = buildSearchUrl(origin, destination, date);
    const isFareResponse = (r: Response) =>
      /\/Flight\/GetLowFareAvailability/i.test(r.url()) && r.request().method() === "POST";

    let fareJson: unknown;
    const onResponse = async (r: Response) => {
      if (fareJson === undefined && isFareResponse(r) && r.ok()) {
        try {
          fareJson = await r.json();
        } catch {
          /* not JSON; ignore */
        }
      }
    };
    page.on("response", onResponse);
    try {
      const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: config.pageTimeoutMs }).catch((err: Error) => {
        // Chrome reports an error status with an empty body (Frontier's 406) as a navigation failure.
        if (/ERR_HTTP_RESPONSE_CODE_FAILURE/.test(err.message)) throw new SessionRefusedError("Frontier refused the page (HTTP 406).");
        throw err;
      });
      if (res && (res.status() === 403 || res.status() === 406)) {
        throw new SessionRefusedError(`Frontier refused the page (HTTP ${res.status()}).`);
      }
      return await this.waitForFares(page, () => fareJson);
    } finally {
      page.off("response", onResponse);
    }
  }

  private async waitForFares(page: Page, got: () => unknown) {
    let fareJson: unknown;
    const deadline = Date.now() + config.pageTimeoutMs;
    let challengeDeadline = 0;
    while (Date.now() < deadline || (challengeDeadline && Date.now() < challengeDeadline)) {
      fareJson = got();
      if (fareJson !== undefined) return fareJson;

      if (await this.isChallenge(page)) {
        if (this.mode === "headless") throw new BlockedError("Frontier showed a bot check (DataDome).");
        if (!challengeDeadline) {
          challengeDeadline = Date.now() + config.challengeWaitMs;
          await this.setWindow(page, "shown");
          await page.bringToFront().catch(() => undefined);
        }
      } else if (await page.evaluate(() => document.readyState === "complete").catch(() => false)) {
        // Page finished loading; fall back to data embedded in the HTML if the XHR never came.
        const embedded = extractEmbeddedJson(await page.content());
        if (embedded !== undefined) {
          await sleep(1500); // give the XHR a moment; it has more fields
          return got() ?? embedded;
        }
        if (await this.noFlightsMessage(page)) return { flights: [] };
      }
      await sleep(500);
    }
    if (challengeDeadline) throw new BlockedError("Frontier's bot check wasn't cleared in time.");
    throw new Error("Timed out waiting for Frontier's fare data.");
  }

  /** Make the Sec-CH-UA client hints match normal desktop Chrome (headless reports "HeadlessChrome"). */
  private async fixClientHints(page: Page) {
    if (!this.userAgent) return;
    try {
      const major = this.userAgent.match(/Chrome\/(\d+)/)?.[1] ?? "120";
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Network.setUserAgentOverride", {
        userAgent: this.userAgent,
        acceptLanguage: "en-US,en;q=0.9",
        platform: "MacIntel",
        userAgentMetadata: {
          brands: [
            { brand: "Chromium", version: major },
            { brand: "Not.A/Brand", version: "24" },
            { brand: "Google Chrome", version: major },
          ],
          fullVersion: `${major}.0.0.0`,
          platform: "macOS",
          platformVersion: "15.0.0",
          architecture: "arm",
          model: "",
          mobile: false,
        },
      });
    } catch {
      /* best-effort */
    }
  }

  /** Frontier refused headless Chrome: restart as minimized real windows for the rest of this run. */
  private async fallBackToHidden() {
    if (this.mode !== "headless") return;
    if (!this.switching) {
      this.switching = (async () => {
        console.warn("[gowilder] Frontier refused headless Chrome; switching to hidden windows (BROWSER_MODE=hidden).");
        this.mode = "hidden";
        const old = this.browser;
        this.browser = null;
        this.starting = null;
        this.idle = [];
        this.workerCount = 0;
        await old?.close().catch(() => undefined);
      })();
    }
    await this.switching;
  }

  /** Minimize the Chrome window (hidden mode), or bring it on screen so you can solve a bot check. */
  private async setWindow(page: Page, state: "hidden" | "shown") {
    if (this.mode !== "hidden") return;
    try {
      const cdp = await page.context().newCDPSession(page);
      const { windowId } = (await cdp.send("Browser.getWindowForTarget")) as { windowId: number };
      if (state === "hidden") {
        await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "minimized" } });
      } else {
        await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } });
        await cdp.send("Browser.setWindowBounds", { windowId, bounds: { left: 80, top: 80, width: 1280, height: 900 } });
      }
      await cdp.detach();
    } catch {
      /* window controls are best-effort */
    }
  }

  private async isChallenge(page: Page) {
    if (page.frames().some((f) => /captcha-delivery\.com|geo\.captcha/i.test(f.url()))) return true;
    const title = await page.title().catch(() => "");
    return /access denied|blocked|captcha/i.test(title);
  }

  private async noFlightsMessage(page: Page) {
    const text = await page.locator("body").innerText({ timeout: 1000 }).catch(() => "");
    return /no flights (are )?available|there are no flights/i.test(text);
  }

  private async capture(page: Page, name: string) {
    if (!config.debugCapture) return;
    await mkdir(DEBUG_DIR, { recursive: true });
    const base = path.join(DEBUG_DIR, `${new Date().toISOString().replace(/[:.]/g, "-")}_${name}`);
    await writeFile(`${base}.html`, await page.content());
    await page.screenshot({ path: `${base}.png`, fullPage: true });
  }

  async close() {
    await this.browser?.close();
  }
}

export const frontierBrowser = new FrontierBrowser();
