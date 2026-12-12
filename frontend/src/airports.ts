import type { Airport } from "@gowilder/shared";

export function airportLabel(a: Airport) {
  const where = a.isDomestic ? a.regionCode || a.region : a.countryName.split(",")[0];
  return `${a.city}, ${where}`;
}

export function matchesQuery(a: Airport, q: string) {
  if (!q) return true;
  const s = q.trim().toLowerCase();
  return (
    a.code.toLowerCase().startsWith(s) ||
    a.city.toLowerCase().includes(s) ||
    a.region.toLowerCase().includes(s) ||
    a.countryName.toLowerCase().includes(s)
  );
}

/** Exact code matches first, then the rest in their existing order. */
export function rankAirports(list: Airport[], q: string) {
  const s = q.trim().toUpperCase();
  const filtered = list.filter((a) => matchesQuery(a, q));
  // With no query, list domestic airports first so group headers appear once each.
  if (!s) return [...filtered.filter((a) => a.isDomestic), ...filtered.filter((a) => !a.isDomestic)];
  return [...filtered.filter((a) => a.code === s), ...filtered.filter((a) => a.code !== s)];
}

/** Group header used in dropdowns: US state for domestic airports, country otherwise. */
export function groupOf(a: Airport) {
  return a.isDomestic ? "United States & territories" : "International";
}
