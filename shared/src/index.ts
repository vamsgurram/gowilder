/** An airport Frontier serves, normalized from GetMarkets. */
export interface Airport {
  code: string;
  city: string;
  /** State or province name (for non-US airports Frontier puts the country here). */
  region: string;
  regionCode: string;
  countryCode: string;
  countryName: string;
  /** US and US territories (Puerto Rico, USVI). */
  isDomestic: boolean;
}

export interface MarketsResponse {
  airports: Airport[];
  /** origin code -> destination codes Frontier flies to from that origin. */
  routes: Record<string, string[]>;
  /** "live" when fetched from Frontier just now or from cache, "fixture" when using the bundled sample. */
  source: "live" | "fixture";
  fetchedAt: string;
}

export interface FlightLeg {
  from: string;
  to: string;
  /** Local times, ISO without offset, e.g. 2026-12-13T08:40:00 */
  depart: string;
  arrive: string;
  flightNumber: string;
  durationMin: number;
}

export interface Fares {
  goWild: number | null;
  discountDen: number | null;
  standard: number | null;
  economyBundle: number | null;
  premiumBundle: number | null;
  businessBundle: number | null;
}

export interface Flight {
  id: string;
  origin: string;
  destination: string;
  depart: string;
  arrive: string;
  durationMin: number;
  stops: number;
  via: string[];
  /** Longest connection in minutes (0 for nonstop). */
  longestLayoverMin: number;
  overnight: boolean;
  nextDayArrival: boolean;
  legs: FlightLeg[];
  fares: Fares;
  seatsLeft: { goWild: number | null; discountDen: number | null; standard: number | null };
}

export type RouteStatus = "ok" | "no-flights" | "blocked" | "error" | "paused";

export interface RouteResult {
  origin: string;
  destination: string;
  date: string;
  status: RouteStatus;
  isInternational: boolean;
  flights: Flight[];
  message?: string;
  /** Frontier refused this search (too many too fast). */
  rateLimited?: boolean;
  fetchedAt: string;
  cached: boolean;
}
