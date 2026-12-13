import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { RouteResult } from "@gowilder/shared";
import { config } from "./config.js";
import { AbortedError, BlockedError, SessionRefusedError, frontierBrowser, type FetchOptions } from "./frontier/browser.js";
import { parseFlights, parseIsInternational } from "./frontier/parse.js";
import { getMarkets } from "./markets.js";

const cache = new Map<string, { value: RouteResult; expiresAt: number }>();
const inflight = new Map<string, Promise<RouteResult>>();

const FIXTURE = fileURLToPath(new URL("../../data/fixtures/low-fare-availability.PHL-ATL.sample.json", import.meta.url));

async function fetchRaw(origin: string, destination: string, date: string, opts: FetchOptions): Promise<unknown> {
  if (config.fareSource === "fixture") {
    if (opts.signal?.aborted) throw new AbortedError("Search was stopped.");
    opts.onStart?.();
    // Re-label the PHL-ATL sample so each route looks distinct in the UI.
    const text = (await readFile(FIXTURE, "utf8")).replaceAll('"PHL"', `"${origin}"`).replaceAll('"ATL"', `"${destination}"`);
    return JSON.parse(text);
  }
  return frontierBrowser.fetchRoute(origin, destination, date, opts);
}

export async function searchRoute(
  origin: string,
  destination: string,
  date: string,
  opts: FetchOptions = {},
): Promise<RouteResult> {
  const key = `${origin}-${destination}-${date}`;
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    opts.onStart?.();
    return { ...hit.value, cached: true };
  }
  const pending = inflight.get(key);
  if (pending) return pending;

  const job = (async (): Promise<RouteResult> => {
    const markets = await getMarkets();
    const dest = markets.airports.find((a) => a.code === destination);
    const orig = markets.airports.find((a) => a.code === origin);
    const base = {
      origin,
      destination,
      date,
      isInternational: !(dest?.isDomestic ?? true) || !(orig?.isDomestic ?? true),
      fetchedAt: new Date().toISOString(),
      cached: false,
    };
    try {
      const raw = await fetchRaw(origin, destination, date, opts);
      const parsed = parseFlights(raw);
      // Guard against Frontier answering with a different search (e.g. a mixed-up session).
      const flights = parsed.filter((f) => f.origin === origin && f.destination === destination);
      if (parsed.length && !flights.length) {
        const got = `${parsed[0].origin}-${parsed[0].destination}`;
        throw new Error(`Frontier returned ${got} instead of ${origin}-${destination}.`);
      }
      const result: RouteResult = {
        ...base,
        isInternational: parseIsInternational(raw) ?? base.isInternational,
        status: flights.length ? "ok" : "no-flights",
        flights,
      };
      cache.set(key, { value: result, expiresAt: Date.now() + config.fareCacheTtlMs });
      return result;
    } catch (err) {
      if (err instanceof AbortedError) throw err;
      const blocked = err instanceof BlockedError && !(err instanceof SessionRefusedError);
      const message =
        err instanceof SessionRefusedError
          ? "Frontier is temporarily refusing searches (too many in a short time). Try again in a few minutes."
          : (err as Error).message;
      return { ...base, status: blocked ? "blocked" : "error", flights: [], message, rateLimited: err instanceof SessionRefusedError };
    }
  })();

  inflight.set(key, job);
  try {
    return await job;
  } finally {
    inflight.delete(key);
  }
}

/** True when every route is already cached, so a search needs no turn in line and no Frontier requests. */
export function allCached(routes: Array<{ origin: string; destination: string }>, date: string) {
  return routes.every((r) => (cache.get(`${r.origin}-${r.destination}-${date}`)?.expiresAt ?? 0) > Date.now());
}
