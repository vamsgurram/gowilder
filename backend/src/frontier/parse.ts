import type { Fares, Flight, FlightLeg } from "@gowilder/shared";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = Record<string, any>;

/** A positive fare, or null when Frontier marks it unavailable (-1, 0 or missing). */
export function fare(v: unknown): number | null {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

/** "1 Seat Left!" / "3 Seats Left!" -> 1 / 3 */
export function seats(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const m = v.match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

/** "02:50:00" or "1.02:15:00" -> minutes */
export function durationToMin(v: unknown): number {
  if (typeof v !== "string") return 0;
  const m = v.match(/^(?:(\d+)\.)?(\d+):(\d+)/);
  if (!m) return 0;
  return Number(m[1] ?? 0) * 1440 + Number(m[2]) * 60 + Number(m[3]);
}

function minutesBetween(a: string, b: string) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 60000);
}

/** True when a connection's wait covers 3 AM local time (i.e. you're stuck at the airport overnight). */
export function spansNight(arrive: string, depart: string) {
  const a = Date.parse(arrive + "Z");
  const d = Date.parse(depart + "Z");
  const day = 86_400_000;
  let three = Math.floor(a / day) * day + 3 * 3_600_000;
  if (three < a) three += day;
  return three <= d;
}

/** Find the flights array wherever it sits (GetLowFareAvailability or the page's embedded data). */
export function findRawFlights(body: unknown): Raw[] {
  const seen = new Set<unknown>();
  const stack: unknown[] = [body];
  while (stack.length) {
    const cur = stack.pop();
    if (!cur || typeof cur !== "object" || seen.has(cur)) continue;
    seen.add(cur);
    if (Array.isArray(cur)) {
      if (cur.length && cur.every((x) => x && typeof x === "object" && Array.isArray((x as Raw).legs) && "goWildFare" in x)) {
        return cur as Raw[];
      }
      stack.push(...cur);
    } else {
      // Prefer outbound journey data over lowest-fare summaries.
      const o = cur as Raw;
      for (const k of Object.keys(o).sort((a) => (a === "flights" ? 1 : -1))) stack.push(o[k]);
    }
  }
  return [];
}

export function parseFlights(body: unknown): Flight[] {
  const out: Flight[] = [];
  for (const f of findRawFlights(body)) {
    const legs: FlightLeg[] = (f.legs as Raw[]).map((l) => ({
      from: l.departureStation,
      to: l.arrivalStation,
      depart: l.departureDate,
      arrive: l.arrivalDate,
      flightNumber: `${l.carrierCode ?? "F9"} ${l.flightNumber}`,
      durationMin: durationToMin(l.duration),
    }));
    if (!legs.length) continue;
    const first = (f.legs as Raw[])[0];
    const last = (f.legs as Raw[])[legs.length - 1];

    let longestLayoverMin = 0;
    let overnight = false;
    for (let i = 1; i < legs.length; i++) {
      const gap = minutesBetween(legs[i - 1].arrive, legs[i].depart);
      longestLayoverMin = Math.max(longestLayoverMin, gap);
      if (spansNight(legs[i - 1].arrive, legs[i].depart)) overnight = true;
    }

    const fares: Fares = {
      goWild: f.isGoWildFareEnabled === false ? null : fare(f.goWildFare),
      discountDen: fare(f.discountDenFare),
      standard: fare(f.standardFare),
      economyBundle: fare(f.economyFare),
      premiumBundle: fare(f.premiumFare),
      businessBundle: fare(f.businessFare),
    };

    out.push({
      id: legs.map((l) => `${l.flightNumber}@${l.depart}`).join("+"),
      origin: legs[0].from,
      destination: legs[legs.length - 1].to,
      depart: legs[0].depart,
      arrive: legs[legs.length - 1].arrive,
      durationMin: first.departureDateUtc && last.arrivalDateUtc
        ? minutesBetween(first.departureDateUtc, last.arrivalDateUtc)
        : legs.reduce((s, l) => s + l.durationMin, 0),
      stops: Number(f.stopCount ?? legs.length - 1),
      via: legs.slice(0, -1).map((l) => l.to),
      longestLayoverMin,
      overnight,
      nextDayArrival: legs[legs.length - 1].arrive.slice(0, 10) !== legs[0].depart.slice(0, 10),
      legs,
      fares,
      seatsLeft: {
        goWild: seats(f.goWildFareSeatsRemaining),
        discountDen: seats(f.discountDenFareSeatsRemaining),
        standard: seats(f.standardFareSeatsRemaining),
      },
    });
  }
  const unique = new Map(out.map((f) => [f.id, f]));
  return [...unique.values()].sort((a, b) => a.depart.localeCompare(b.depart));
}

/** Frontier's own international flag if present in the response. */
export function parseIsInternational(body: unknown): boolean | undefined {
  const lf = (body as Raw)?.lowFareData?.[0];
  return typeof lf?.isInternational === "boolean" ? lf.isInternational : undefined;
}

/** Pull the embedded flight JSON out of the select page's HTML, if present. */
export function extractEmbeddedJson(html: string): unknown | undefined {
  const m = html.match(/FlightData\s*=\s*'([^']+)'/) ?? html.match(/FlightData\s*=\s*(\{[\s\S]*?\});\s*\n/);
  if (!m) return undefined;
  const text = m[1]
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
