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
