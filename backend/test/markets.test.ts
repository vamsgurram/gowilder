import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeMarkets, type RawMarkets } from "../src/markets.js";

const raw = JSON.parse(
  readFileSync(new URL("../../data/fixtures/markets.sample.json", import.meta.url), "utf8"),
) as RawMarkets;

describe("normalizeMarkets", () => {
  const m = normalizeMarkets(raw, "fixture");

  it("lists every airport, sorted by city", () => {
    expect(m.airports).toHaveLength(raw.marketDetails.length);
    const cities = m.airports.map((a) => a.city);
    expect(cities).toEqual([...cities].sort((a, b) => a.localeCompare(b)));
  });

  it("marks US and Puerto Rico as domestic and others as international", () => {
    const byCode = Object.fromEntries(m.airports.map((a) => [a.code, a]));
    expect(byCode.ATL.isDomestic).toBe(true);
    expect(byCode.SJU?.isDomestic ?? true).toBe(true);
    expect(byCode.CUN.isDomestic).toBe(false);
  });

  it("builds a route map with only known airports and no self-routes", () => {
    const codes = new Set(m.airports.map((a) => a.code));
    for (const [from, tos] of Object.entries(m.routes)) {
      expect(codes.has(from)).toBe(true);
      for (const to of tos) {
        expect(codes.has(to)).toBe(true);
        expect(to).not.toBe(from);
      }
    }
    expect(m.routes.ATL).toContain("MCO");
  });
});
