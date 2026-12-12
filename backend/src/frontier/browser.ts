import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { BrowserContext, Page, Response } from "playwright";
import { config } from "../config.js";
import { extractEmbeddedJson } from "./parse.js";

const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const DEBUG_DIR = path.join(REPO_ROOT, "data", "debug");

export class BlockedError extends Error {}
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

/**
 * One shared, persistent browser with a small pool of hidden tabs.
 * Up to SEARCH_CONCURRENCY routes load at once; starts are spaced by a random pause.
 */
class FrontierBrowser {
  private context: BrowserContext | null = null;
  private starting: Promise<BrowserContext> | null = null;
  private idle: Page[] = [];
  private pageCount = 0;
  private waiters: Array<(p: Page) => void> = [];
  private startGate: Promise<void> = Promise.resolve();
  private lastStartAt = 0;

  private async getContext(): Promise<BrowserContext> {
    if (this.context) return this.context;
    if (!this.starting) {
      this.starting = (async () => {
        const { chromium } = await import("playwright");
        const ctx = await chromium.launchPersistentContext(path.resolve(REPO_ROOT, config.browserProfileDir), {
          channel: config.browserExecutablePath ? undefined : config.browserChannel || undefined,
          executablePath: config.browserExecutablePath,
          headless: config.browserMode === "headless",
          viewport: { width: 1280, height: 900 },
          locale: "en-US",
          timezoneId: "America/New_York",
          args: [
            "--disable-blink-features=AutomationControlled",
            // Keep pages running normally while the window is minimized.
            "--disable-background-timer-throttling",
            "--disable-backgrounding-occluded-windows",
            "--disable-renderer-backgrounding",
            ...(config.browserMode === "hidden" ? ["--window-position=-2400,-2400", "--window-size=1280,900"] : []),
          ],
          ignoreDefaultArgs: ["--enable-automation"],
        });
        ctx.on("close", () => {
          this.context = null;
          this.starting = null;
          this.idle = [];
          this.pageCount = 0;
        });
        this.context = ctx;
        // The window Chrome opens at launch becomes the first tab in the pool.
        const first = ctx.pages()[0];
        if (first) {
          this.pageCount = 1;
          this.idle.push(first);
          await this.setWindow(first, "hidden");
        }
        return ctx;
      })().catch((err) => {
        this.starting = null;
        throw err;
      });
    }
    return this.starting;
  }

  /** Get a free tab, opening a new hidden one if the pool isn't full, else wait for one. */
  private async acquirePage(): Promise<Page> {
    const ctx = await this.getContext();
    while (this.idle.length) {
      const p = this.idle.pop()!;
      if (!p.isClosed()) return p;
      this.pageCount--;
    }
    if (this.pageCount < Math.max(1, config.searchConcurrency)) {
      this.pageCount++;
      try {
        const p = await ctx.newPage();
        await this.setWindow(p, "hidden");
        return p;
      } catch (err) {
        this.pageCount--;
        throw err;
      }
    }
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  private releasePage(p: Page) {
    if (p.isClosed()) {
      this.pageCount--;
      return;
    }
    const next = this.waiters.shift();
    if (next) next(p);
    else this.idle.push(p);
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
    const page = await this.acquirePage();
    try {
      await this.waitForStartSlot();
      if (opts.signal?.aborted) throw new AbortedError("Search was stopped.");
      opts.onStart?.();
      try {
        return await this.loadAndCapture(page, origin, destination, date);
      } catch (err) {
        await this.capture(page, `${origin}-${destination}-${date}`).catch(() => undefined);
        throw err;
      } finally {
        await this.setWindow(page, "hidden");
        await page.goto("about:blank").catch(() => undefined);
      }
    } finally {
      this.releasePage(page);
    }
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
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: config.pageTimeoutMs });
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
        if (config.browserMode === "headless") throw new BlockedError("Frontier showed a bot check (DataDome).");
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

  /** Minimize the Chrome window (hidden mode), or bring it on screen so you can solve a bot check. */
  private async setWindow(page: Page, state: "hidden" | "shown") {
    if (config.browserMode !== "hidden" || !this.context) return;
    try {
      const cdp = await this.context.newCDPSession(page);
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
    await this.context?.close();
  }
}

export const frontierBrowser = new FrontierBrowser();
