export const config = {
  host: process.env.BACKEND_HOST ?? "127.0.0.1",
  port: Number(process.env.BACKEND_PORT ?? 8787),
  /** "live" fetches from Frontier (falls back to the fixture on failure); "fixture" never calls Frontier. */
  marketsSource: (process.env.MARKETS_SOURCE ?? "live") as "live" | "fixture",
  marketsTtlMs: Number(process.env.MARKETS_TTL_HOURS ?? 24) * 60 * 60 * 1000,
  frontierBaseUrl: process.env.FRONTIER_BASE_URL ?? "https://booking.flyfrontier.com",
  userAgent:
    process.env.BROWSER_USER_AGENT ??
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36",
};
