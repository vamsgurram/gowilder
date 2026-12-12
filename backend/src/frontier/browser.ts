import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { BrowserContext, Page, Response } from "playwright";
import { config } from "../config.js";
import { extractEmbeddedJson } from "./parse.js";

const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const DEBUG_DIR = path.join(REPO_ROOT, "data", "debug");

export class BlockedError extends Error {}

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

/** One shared, persistent browser. Requests run one at a time with a random pause between them. */
class FrontierBrowser {
  private context: BrowserContext | null = null;
  private starting: Promise<BrowserContext> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private lastRequestAt = 0;

  private async getContext(): Promise<BrowserContext> {
    if (this.context) return this.context;
    if (!this.starting) {
      this.starting = (async () => {
        const { chromium } = await import("playwright");
        const ctx = await chromium.launchPersistentContext(path.resolve(REPO_ROOT, config.browserProfileDir), {
          channel: config.browserExecutablePath ? undefined : config.browserChannel || undefined,
          executablePath: config.browserExecutablePath,
          headless: config.browserHeadless,
          viewport: { width: 1280, height: 900 },
          locale: "en-US",
          timezoneId: "America/New_York",
          args: ["--disable-blink-features=AutomationControlled"],
          ignoreDefaultArgs: ["--enable-automation"],
        });
        ctx.on("close", () => {
          this.context = null;
          this.starting = null;
        });
        this.context = ctx;
        return ctx;
      })().catch((err) => {
        this.starting = null;
        throw err;
      });
    }
    return this.starting;
  }

  /** Queue a job so only one search runs at a time, spaced out by a random delay. */
  run<T>(job: () => Promise<T>): Promise<T> {
    const next = this.queue.then(async () => {
      const wait = this.lastRequestAt + config.minDelayMs + Math.random() * (config.maxDelayMs - config.minDelayMs) - Date.now();
      if (wait > 0) await sleep(wait);
      try {
        return await job();
      } finally {
        this.lastRequestAt = Date.now();
      }
    });
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** Open Frontier's search page for one route and return the fare JSON the page loads. */
  fetchRoute(origin: string, destination: string, date: string): Promise<unknown> {
    return this.run(async () => {
      const ctx = await this.getContext();
      const page = await ctx.newPage();
      try {
        return await this.loadAndCapture(page, origin, destination, date);
      } catch (err) {
        await this.capture(page, `${origin}-${destination}-${date}`).catch(() => undefined);
        throw err;
      } finally {
        await page.close().catch(() => undefined);
      }
    });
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

    await page.goto(url, { waitUntil: "domcontentloaded", timeout: config.pageTimeoutMs });

    const deadline = Date.now() + config.pageTimeoutMs;
    let challengeDeadline = 0;
    while (Date.now() < deadline || (challengeDeadline && Date.now() < challengeDeadline)) {
      if (fareJson !== undefined) return fareJson;

      if (await this.isChallenge(page)) {
        if (config.browserHeadless) throw new BlockedError("Frontier showed a bot check (DataDome).");
        if (!challengeDeadline) {
          challengeDeadline = Date.now() + config.challengeWaitMs;
          await page.bringToFront().catch(() => undefined);
        }
      } else if (await page.evaluate(() => document.readyState === "complete").catch(() => false)) {
        // Page finished loading; fall back to data embedded in the HTML if the XHR never came.
        const embedded = extractEmbeddedJson(await page.content());
        if (embedded !== undefined) {
          await sleep(1500); // give the XHR a moment; it has more fields
          return fareJson ?? embedded;
        }
        if (await this.noFlightsMessage(page)) return { flights: [] };
      }
      await sleep(500);
    }
    if (challengeDeadline) throw new BlockedError("Frontier's bot check wasn't cleared in time.");
    throw new Error("Timed out waiting for Frontier's fare data.");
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
