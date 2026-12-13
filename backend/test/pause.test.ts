import { describe, expect, it, vi } from "vitest";

process.env.FARE_SOURCE = "fixture";
process.env.MARKETS_SOURCE = "fixture";
process.env.LOG_LEVEL = "silent";

// The first route Frontier "refuses"; everything after it must be paused, not searched.
let calls = 0;
vi.mock("../src/search.js", () => ({
  allCached: () => false,
  searchRoute: async (origin: string, destination: string, date: string, opts: { signal?: AbortSignal; onStart?: () => void }) => {
    if (opts.signal?.aborted) throw new Error("aborted");
    opts.onStart?.();
    calls++;
    await new Promise((r) => setTimeout(r, 5));
    if (opts.signal?.aborted) throw new Error("aborted");
    return { origin, destination, date, status: "error", rateLimited: true, isInternational: false, flights: [], fetchedAt: "", cached: false };
  },
}));

describe("rate limit pause", () => {
  it("marks every route paused once Frontier refuses, and stops searching", async () => {
    const { buildApp } = await import("../src/app.js");
    const app = buildApp();
    const res = await app.inject({ url: "/api/search?origins=PHL&destinations=ATL,MCO,DEN,LAS,MIA,TPA&date=2026-12-13" });
    const results = res.body
      .split("\n\n")
      .filter((b) => b.startsWith("event: route"))
      .map((b) => JSON.parse(b.split("\n")[1].slice(6)));
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((r) => r.status === "paused")).toBe(true);
    expect(calls).toBeLessThanOrEqual(results.length);
    expect(res.body).toContain("event: done");
    await app.close();
  });
});
