import { useMemo, useState } from "react";
import type { Airport } from "@gowilder/shared";
import { AirportPicker } from "./components/AirportPicker";
import { SearchResults } from "./components/SearchResults";
import { useSearch } from "./useSearch";
import { useMarkets } from "./useMarkets";

const MAX_ORIGINS = 3;

function tomorrowISO() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toLocaleDateString("en-CA"); // YYYY-MM-DD in local time
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="inline-flex cursor-pointer select-none items-center gap-2 text-sm text-slate-700">
      <input
        type="checkbox"
        className="h-4 w-4 rounded border-slate-300 accent-brand-600"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}

export default function App() {
  const { data, error, loading } = useMarkets();
  const [origins, setOrigins] = useState<string[]>([]);
  // Empty means "anywhere Frontier flies".
  const [destinations, setDestinations] = useState<string[]>([]);
  const anywhere = destinations.length === 0;
  const [date, setDate] = useState(tomorrowISO());
  const [goWildOnly, setGoWildOnly] = useState(false);
  const [nonstopOnly, setNonstopOnly] = useState(false);
  const [domesticOnly, setDomesticOnly] = useState(true);
  const { state: search, start, stop } = useSearch();
  const searching = !!search?.running;

  const airports = data?.airports ?? [];
  const byCode = useMemo(() => new Map(airports.map((a) => [a.code, a])), [airports]);

  // How many of the selected origins fly to each destination.
  const reach = useMemo(() => {
    const counts = new Map<string, number>();
    for (const o of origins) for (const d of data?.routes[o] ?? []) counts.set(d, (counts.get(d) ?? 0) + 1);
    return counts;
  }, [origins, data]);

  const originOptions = airports;
  const destinationOptions = useMemo(
    () => (origins.length ? airports.filter((a) => reach.has(a.code) && !origins.includes(a.code)) : airports),
    [airports, origins, reach],
  );

  // Routes the search will check: only pairs Frontier actually flies.
  const routes = useMemo(() => {
    const out: Array<[string, string]> = [];
    for (const o of origins) {
      for (const d of data?.routes[o] ?? []) {
        if (!anywhere && !destinations.includes(d)) continue;
        if (anywhere && domesticOnly && !byCode.get(d)?.isDomestic) continue;
        if (origins.includes(d)) continue;
        out.push([o, d]);
      }
    }
    return out;
  }, [origins, destinations, anywhere, domesticOnly, data, byCode]);

  // Rough time estimate: one search starts every ~4.5 s (the pace Frontier tolerates), plus ~10 s to open Frontier.
  const estSeconds = Math.round(routes.length * 4.5 + 10);
  const estimate = estSeconds < 90 ? `${Math.ceil(estSeconds / 10) * 10} s` : `${Math.round(estSeconds / 60)} min`;
  const canSearch = origins.length > 0 && routes.length > 0 && !searching;
  const searchNote =
    origins.length === 0
      ? "Pick an origin"
      : searching
        ? `Searching Frontier… ${Object.keys(search!.results).length}/${search!.planned.length || routes.length}`
        : routes.length === 0
          ? "None of these origins fly there"
          : `${routes.length} route${routes.length === 1 ? "" : "s"} to check${routes.length > 8 ? ` · est. ${estimate}` : ""}`;

  function runSearch() {
    if (!canSearch) return;
    const flyingFrom = [...new Set(routes.map(([o]) => o))];
    const flyingTo = [...new Set(routes.map(([, d]) => d))];
    start(flyingFrom, flyingTo, date);
  }

  const destHint = (a: Airport) => (origins.length > 1 ? `from ${reach.get(a.code)} of ${origins.length}` : undefined);

  return (
    <div className="min-h-screen">
      <header className="relative overflow-hidden">
        <div className="hud-grid pointer-events-none absolute inset-0" />
        <div className="relative mx-auto max-w-5xl px-6 pb-12 pt-10">
          <div className="flex items-center gap-3">
            <span className="glow inline-block h-3 w-3 rounded-full bg-brand-500" />
            <span className="font-mono text-[11px] uppercase tracking-[0.3em] text-slate-500">frontier gowild! radar</span>
          </div>
          <h1 className="mt-3 font-display text-4xl font-extrabold tracking-[0.12em] text-slate-900 sm:text-5xl">
            GO<span className="text-brand-500">WILD</span>ER
          </h1>
          <p className="mt-3 max-w-xl text-slate-500">Every GoWild! seat from your airports, side by side. Pick origins, pick where, hit search.</p>
        </div>
      </header>

      <main className="mx-auto -mt-2 max-w-5xl px-6 pb-16">
        <section className="relative z-30 rounded-2xl bg-surface/90 p-6 shadow-2xl shadow-black/40 ring-1 ring-slate-200 backdrop-blur">
          {loading && <p className="text-sm text-slate-500">Loading Frontier airports…</p>}
          {error && <p className="text-sm text-red-600">Could not load airports: {error}. Is the backend running?</p>}

          {data && (
            <>
              <div className="grid gap-4 md:grid-cols-[1.4fr_1fr_auto]">
                <AirportPicker
                  multiple
                  max={MAX_ORIGINS}
                  label={`From (up to ${MAX_ORIGINS})`}
                  placeholder="Type a city or code, e.g. PHL"
                  options={originOptions}
                  value={origins}
                  onChange={setOrigins}
                />
                <AirportPicker
                  multiple
                  label="To (leave empty for anywhere)"
                  placeholder="Anywhere, or pick destinations"
                  options={destinationOptions}
                  value={destinations}
                  onChange={setDestinations}
                  hint={destHint}
                />
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Depart
                  </label>
                  <input
                    type="date"
                    className="h-12 rounded-xl border border-slate-300 bg-slate-100 px-3 font-mono text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
                    min={new Date().toLocaleDateString("en-CA")}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
                <Toggle label="GoWild! only" checked={goWildOnly} onChange={setGoWildOnly} />
                <Toggle label="Nonstop only" checked={nonstopOnly} onChange={setNonstopOnly} />
                {anywhere && (
                  <Toggle label="Domestic only" checked={domesticOnly} onChange={setDomesticOnly} />
                )}
                <div className="mt-4 flex w-full flex-col gap-2 sm:ml-auto sm:mt-0 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
                  <span className="text-center text-xs text-slate-500 sm:text-right">{searchNote}</span>
                  <button
                    type="button"
                    disabled={!canSearch}
                    onClick={runSearch}
                    className="glow inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 py-2.5 font-display text-sm font-semibold uppercase tracking-widest text-slate-50 transition hover:bg-brand-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
                  >
                    {searching && (
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                    )}
                    Search
                  </button>
                </div>
              </div>

              {data.source === "fixture" && (
                <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Showing the bundled airport list because Frontier could not be reached just now.
                </p>
              )}
            </>
          )}
        </section>

        {search && (
          <SearchResults search={search} airports={byCode} goWildOnly={goWildOnly} nonstopOnly={nonstopOnly} onStop={stop} />
        )}

        {!search && origins.length > 0 && routes.length > 1 && (
          <section className="mt-6 rounded-2xl bg-surface/90 p-6 shadow-2xl shadow-black/40 ring-1 ring-slate-200 backdrop-blur">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Routes this search will cover ({routes.length})
            </h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {routes.map(([o, d]) => (
                <span key={`${o}-${d}`} className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs text-slate-700">
                  {o}→{d}
                </span>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
