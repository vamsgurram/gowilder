import { fileURLToPath } from "node:url";

const bool = (v: string | undefined, d: boolean) => (v === undefined || v === "" ? d : /^(1|true|yes)$/i.test(v));

export const config = {
  host: process.env.BACKEND_HOST ?? "127.0.0.1",
  port: Number(process.env.BACKEND_PORT ?? 8787),
  /** Built web app to serve (run `npm run build`). Used by `npm run serve`, so one port serves everything. */
  webDir: process.env.WEB_DIR ?? fileURLToPath(new URL("../../frontend/dist", import.meta.url)),
  /** "live" fetches from Frontier (falls back to the fixture on failure); "fixture" never calls Frontier. */
  marketsSource: (process.env.MARKETS_SOURCE ?? "live") as "live" | "fixture",
  marketsTtlMs: Number(process.env.MARKETS_TTL_HOURS ?? 24) * 60 * 60 * 1000,
  frontierBaseUrl: process.env.FRONTIER_BASE_URL ?? "https://booking.flyfrontier.com",
  /** Search page URL. Placeholders: {origin} {destination} {date} (YYYY-MM-DD) {dateLong} (e.g. Dec 13, 2026). */
  searchUrlTemplate:
    process.env.FRONTIER_SEARCH_URL ??
    "https://booking.flyfrontier.com/Flight/InternalSelect?o1={origin}&d1={destination}&dd1={dateLong}&ADT=1&mon=true&promo=",
  userAgent:
    process.env.BROWSER_USER_AGENT ??
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36",

  /** "fixture" serves the bundled PHL-ATL sample for every route (UI work without hitting Frontier). */
  fareSource: (process.env.FARE_SOURCE ?? "live") as "live" | "fixture",
  /** "chrome" uses your installed Google Chrome; "" uses Playwright's bundled Chromium. */
  browserChannel: process.env.BROWSER_CHANNEL ?? "chrome",
  /** Optional explicit browser binary (overrides channel). */
  browserExecutablePath: process.env.BROWSER_EXECUTABLE_PATH || undefined,
  /**
   * headless = no window or tabs at all (default)
   * hidden   = real Chrome windows kept minimized; one pops up if Frontier shows a bot check
   * visible  = Chrome windows stay on screen
   */
  browserMode: ((process.env.BROWSER_MODE ||
    (bool(process.env.BROWSER_HEADLESS, true) ? "headless" : "hidden")) as "hidden" | "visible" | "headless"),
  browserProfileDir: process.env.BROWSER_PROFILE_DIR ?? ".browser-profile",
  pageTimeoutMs: Number(process.env.PAGE_TIMEOUT_SECONDS ?? 45) * 1000,
  /** How long to wait for you to solve a bot check in the visible window. */
  challengeWaitMs: Number(process.env.CHALLENGE_WAIT_SECONDS ?? 90) * 1000,
  /** Skip images, fonts and analytics on Frontier's pages so they load faster. */
  lightPages: bool(process.env.LIGHT_PAGES, true),
  /** Frontier refuses a session after ~5 searches, so each worker starts a fresh one after this many. */
  searchesPerSession: Number(process.env.SEARCHES_PER_SESSION ?? 12),
  /** How many hidden tabs load routes at the same time. */
  // Look up each route in Frontier's calendar first and skip routes with no flights that day. Off by default:
  // the ~60 extra calls delay the start by 30+ s and use up the rate-limit allowance, saving little time.
  scheduleCheck: bool(process.env.SCHEDULE_CHECK, false),
  /** Sharing the app: searches take turns. */
  maxRoutesPerSearch: Number(process.env.MAX_ROUTES_PER_SEARCH ?? 500),
  concurrentSearches: Number(process.env.CONCURRENT_SEARCHES ?? 1),
  maxWaitingSearches: Number(process.env.MAX_WAITING_SEARCHES ?? 8),
  maxSearchesPerPerson: Number(process.env.MAX_SEARCHES_PER_PERSON ?? 2),
  searchConcurrency: Number(process.env.SEARCH_CONCURRENCY ?? 2),
  /** Random pause between the moments any two searches start. */
  minDelayMs: Number(process.env.MIN_DELAY_SECONDS ?? 4) * 1000,
  maxDelayMs: Number(process.env.MAX_DELAY_SECONDS ?? 5) * 1000,
  /** Pause before retrying a route Frontier refused (HTTP 406). */
  refusedRetryDelayMs: Number(process.env.REFUSED_RETRY_SECONDS ?? 20) * 1000,
  fareCacheTtlMs: Number(process.env.CACHE_TTL_MINUTES ?? 15) * 60 * 1000,
  /** Save page HTML + screenshot to data/debug when a route fails. */
  debugCapture: bool(process.env.DEBUG_CAPTURE, true),
};
