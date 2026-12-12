import { beforeAll, describe, expect, it } from "vitest";

process.env.FARE_SOURCE = "fixture";
process.env.MARKETS_SOURCE = "fixture";
process.env.LOG_LEVEL = "silent";
process.env.MIN_DELAY_SECONDS = "0";
process.env.MAX_DELAY_SECONDS = "0";

let buildApp: typeof import("../src/app.js").buildApp;
beforeAll(async () => {
  ({ buildApp } = await import("../src/app.js"));
});

function parseSse(body: string) {
  return body
    .split("\n\n")
    .filter((b) => b.startsWith("event:"))
    .map((b) => {
      const [ev, data] = b.split("\n");
      return { event: ev.slice(7), data: JSON.parse(data.slice(6)) };
    });
}

describe("GET /api/search", () => {
  it("streams a plan, one result per served route, then done", async () => {
    const app = buildApp();
    // XNA is not served from every origin; only real routes should be planned.
    const res = await app.inject({ url: "/api/search?origins=PHL,BWI,DEN&destinations=ATL&date=2026-12-13" });
    expect(res.headers["content-type"]).toContain("text/event-stream");
    const events = parseSse(res.body);
    const plan = events.find((e) => e.event === "plan")!.data;
    const routes = events.filter((e) => e.event === "route").map((e) => e.data);
    expect(plan.routes.length).toBe(routes.length);
    expect(routes.every((r) => r.status === "ok" && r.destination === "ATL")).toBe(true);
    expect(new Set(routes.map((r) => r.origin))).toEqual(new Set(plan.routes.map((r: { origin: string }) => r.origin)));
    expect(routes.find((r) => r.origin === "BWI").flights[0].origin).toBe("BWI");
    expect(events.at(-1)!.event).toBe("done");
    await app.close();
  });

  it("rejects bad input and more than 3 origins", async () => {
    const app = buildApp();
    const res = await app.inject({ url: "/api/search?origins=PHL&destinations=&date=2026-12-13" });
    expect(res.statusCode).toBe(400);
    const four = await app.inject({ url: "/api/search?origins=PHL,BWI,DEN,LAS&destinations=ATL&date=2026-12-13" });
    expect(four.statusCode).toBe(400);
    await app.close();
  });
});
