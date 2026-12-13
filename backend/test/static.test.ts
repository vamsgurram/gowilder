import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = mkdtempSync(path.join(tmpdir(), "gowilder-web-"));
writeFileSync(path.join(dir, "index.html"), "<html>GoWilder app</html>");
process.env.WEB_DIR = dir;
process.env.MARKETS_SOURCE = "fixture";
process.env.FARE_SOURCE = "fixture";
process.env.LOG_LEVEL = "silent";

describe("serving the built web app", () => {
  it("serves the page, falls back to it for app routes, and keeps /api as JSON 404s", async () => {
    const { buildApp } = await import("../src/app.js");
    const app = buildApp();
    expect((await app.inject({ url: "/" })).body).toContain("GoWilder app");
    expect((await app.inject({ url: "/anything/else" })).body).toContain("GoWilder app");
    const api = await app.inject({ url: "/api/nope" });
    expect(api.statusCode).toBe(404);
    expect(api.json()).toEqual({ error: "Not found" });
    expect((await app.inject({ url: "/api/health" })).json()).toEqual({ ok: true });
    await app.close();
  });
});
