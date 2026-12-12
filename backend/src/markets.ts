import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Airport, MarketsResponse } from "@gowilder/shared";
import { config } from "./config.js";

/** Raw shape of Frontier's Resource/GetMarkets response (only the fields we use). */
export interface RawMarkets {
  marketDetails: Array<{
    stationCode: string;
    stationName: string;
    state: string;
    stateCode: string;
    countryCode: string;
    countryHeader: string;
  }>;
  markets: Array<{ fromStation: string; toStations: string[] }>;
}

const DOMESTIC_COUNTRIES = new Set(["US", "PR", "VI"]);
const FIXTURE_PATH = fileURLToPath(new URL("../../data/fixtures/markets.sample.json", import.meta.url));

export function normalizeMarkets(raw: RawMarkets, source: MarketsResponse["source"]): MarketsResponse {
  const airports: Airport[] = raw.marketDetails
    .map((m) => ({
      code: m.stationCode,
      city: m.stationName,
      region: m.state,
      regionCode: m.stateCode,
      countryCode: m.countryCode,
      countryName: m.countryHeader,
      isDomestic: DOMESTIC_COUNTRIES.has(m.countryCode),
    }))
    .sort((a, b) => a.city.localeCompare(b.city));

  const known = new Set(airports.map((a) => a.code));
  const routes: Record<string, string[]> = {};
  for (const { fromStation, toStations } of raw.markets) {
    if (!known.has(fromStation)) continue;
    routes[fromStation] = [...new Set(toStations.filter((s) => known.has(s) && s !== fromStation))].sort();
  }
  return { airports, routes, source, fetchedAt: new Date().toISOString() };
}

async function fetchLive(): Promise<RawMarkets> {
  const res = await fetch(`${config.frontierBaseUrl}/Resource/GetMarkets?_=${Date.now()}`, {
    headers: {
      accept: "application/json, text/javascript, */*; q=0.01",
      "accept-language": "en-US,en;q=0.9",
      origin: "https://www.flyfrontier.com",
      "user-agent": config.userAgent,
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`GetMarkets returned HTTP ${res.status}`);
  const body = (await res.json()) as RawMarkets;
  if (!Array.isArray(body?.marketDetails) || !Array.isArray(body?.markets)) {
    throw new Error("GetMarkets response did not have the expected shape");
  }
  return body;
}

async function loadFixture(): Promise<RawMarkets> {
  return JSON.parse(await readFile(FIXTURE_PATH, "utf8")) as RawMarkets;
}

let cache: { value: MarketsResponse; expiresAt: number } | null = null;

export async function getMarkets(log?: { warn: (o: object, msg: string) => void }): Promise<MarketsResponse> {
  if (cache && cache.expiresAt > Date.now()) return cache.value;

  let value: MarketsResponse;
  if (config.marketsSource === "fixture") {
    value = normalizeMarkets(await loadFixture(), "fixture");
  } else {
    try {
      value = normalizeMarkets(await fetchLive(), "live");
    } catch (err) {
      log?.warn({ err }, "Live GetMarkets failed, using bundled fixture");
      value = normalizeMarkets(await loadFixture(), "fixture");
      // Retry live sooner than the normal TTL.
      cache = { value, expiresAt: Date.now() + 5 * 60 * 1000 };
      return value;
    }
  }
  cache = { value, expiresAt: Date.now() + config.marketsTtlMs };
  return value;
}

export function clearMarketsCache() {
  cache = null;
}
