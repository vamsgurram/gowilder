import { useMemo, useState } from "react";
import type { Airport, RouteResult } from "@gowilder/shared";
import { ANYWHERE, AirportPicker } from "./components/AirportPicker";
import { RouteResults } from "./components/RouteResults";
import { useMarkets } from "./useMarkets";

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
  const [destination, setDestination] = useState<string>(ANYWHERE);
  const [date, setDate] = useState(tomorrowISO());
  const [goWildOnly, setGoWildOnly] = useState(false);
  const [nonstopOnly, setNonstopOnly] = useState(false);
  const [domesticOnly, setDomesticOnly] = useState(true);
  const [result, setResult] = useState<RouteResult | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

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

  // Routes the search will need to check (shown as a preview; search itself arrives in milestone 2).
  const routes = useMemo(() => {
    const out: Array<[string, string]> = [];
    for (const o of origins) {
      for (const d of data?.routes[o] ?? []) {
        if (destination !== ANYWHERE && d !== destination) continue;
        if (destination === ANYWHERE && domesticOnly && !byCode.get(d)?.isDomestic) continue;
        if (origins.includes(d)) continue;
        out.push([o, d]);
      }
    }
    return out;
  }, [origins, destination, domesticOnly, data, byCode]);

  // Milestone 2: one origin to one destination. Multi-origin and Anywhere arrive in milestones 3 and 4.
  const canSearch = origins.length === 1 && destination !== ANYWHERE && !searching;
  const searchNote =
    origins.length === 0
      ? "Pick an origin"
      : origins.length > 1
        ? "Multiple origins arrive in the next milestone"
        : destination === ANYWHERE
          ? "Anywhere arrives in a later milestone"
          : searching
            ? "Searching Frontier… (a Chrome window may open)"
            : `${routes.length} route to check`;

  async function runSearch() {
    if (!canSearch) return;
    setSearching(true);
    setSearchError(null);
    try {
      const q = new URLSearchParams({ origin: origins[0], destination, date });
      const r = await fetch(`/api/route?${q}`);
      if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.error ?? `Server returned ${r.status}`);
      setResult((await r.json()) as RouteResult);
    } catch (e) {
      setSearchError((e as Error).message);
    } finally {
      setSearching(false);
    }
  }

  const destHint = (a: Airport) => (origins.length > 1 ? `from ${reach.get(a.code)} of ${origins.length}` : undefined);

  return (
    <div className="min-h-screen">
      <header className="bg-gradient-to-r from-brand-700 to-brand-500 text-white">
        <div className="mx-auto max-w-5xl px-6 py-8">
          <h1 className="text-3xl font-black tracking-tight">GoWilder</h1>
          <p className="mt-1 text-brand-100">Find every Frontier GoWild! seat from your airports, side by side.</p>
        </div>
      </header>

      <main className="mx-auto -mt-6 max-w-5xl px-6 pb-16">
        <section className="rounded-2xl bg-white p-6 shadow-xl ring-1 ring-slate-200">
          {loading && <p className="text-sm text-slate-500">Loading Frontier airports…</p>}
          {error && <p className="text-sm text-red-600">Could not load airports: {error}. Is the backend running?</p>}

          {data && (
            <>
              <div className="grid gap-4 md:grid-cols-[1.4fr_1fr_auto]">
                <AirportPicker
                  multiple
                  label="From (one or more)"
                  placeholder="Type a city or code, e.g. PHL"
                  options={originOptions}
                  value={origins}
                  onChange={setOrigins}
                />
                <AirportPicker
                  label="To"
                  placeholder="Anywhere"
                  allowAnywhere
                  options={destinationOptions}
                  value={destination}
                  onChange={setDestination}
                  hint={destHint}
                />
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Depart
                  </label>
                  <input
                    type="date"
                    className="h-12 rounded-xl border border-slate-300 px-3 text-sm shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
                    min={new Date().toLocaleDateString("en-CA")}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
                <Toggle label="GoWild! only" checked={goWildOnly} onChange={setGoWildOnly} />
                <Toggle label="Nonstop only" checked={nonstopOnly} onChange={setNonstopOnly} />
                {destination === ANYWHERE && (
                  <Toggle label="Domestic only" checked={domesticOnly} onChange={setDomesticOnly} />
                )}
                <div className="ml-auto flex items-center gap-3">
                  <span className="text-sm text-slate-500">{searchNote}</span>
                  <button
                    type="button"
                    disabled={!canSearch}
                    onClick={runSearch}
                    className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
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

        {searchError && (
          <p className="mt-6 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">Search failed: {searchError}</p>
        )}

        {result && (
          <RouteResults result={result} airports={byCode} goWildOnly={goWildOnly} nonstopOnly={nonstopOnly} />
        )}

        {!result && origins.length > 0 && routes.length > 1 && (
          <section className="mt-6 rounded-2xl bg-white p-6 shadow ring-1 ring-slate-200">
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
