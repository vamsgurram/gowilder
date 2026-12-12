import { useMemo, useState } from "react";
import type { Airport, Flight, RouteResult } from "@gowilder/shared";
import { goWildWindow } from "../gowild";
import { longDate, money } from "../format";
import { routeKey, type SearchState } from "../useSearch";
import { FlightTable } from "./FlightTable";

type SortKey = "depart" | "goWild" | "duration";

interface Props {
  search: SearchState;
  airports: Map<string, Airport>;
  goWildOnly: boolean;
  nonstopOnly: boolean;
  onStop: () => void;
}

function cheapestGoWild(r: RouteResult) {
  const v = r.flights.map((f) => f.fares.goWild).filter((x): x is number => x !== null);
  return v.length ? Math.min(...v) : null;
}

function RouteChip({ r, result, current, active, onClick }: {
  r: { origin: string; destination: string };
  result?: RouteResult;
  current: boolean;
  active: boolean;
  onClick: () => void;
}) {
  const gw = result ? result.flights.filter((f) => f.fares.goWild !== null).length : 0;
  const low = result ? cheapestGoWild(result) : null;
  let tone = "bg-slate-100 text-slate-500";
  let detail = "waiting";
  if (current) {
    tone = "bg-sky-50 text-sky-700 ring-1 ring-sky-200";
    detail = "searching…";
  } else if (result?.status === "ok") {
    tone = gw ? "bg-brand-50 text-brand-700 ring-1 ring-brand-100" : "bg-white text-slate-600 ring-1 ring-slate-200";
    detail = gw ? `${gw} GoWild! · ${money(low)}` : "no GoWild!";
  } else if (result?.status === "no-flights") {
    tone = "bg-white text-slate-400 ring-1 ring-slate-200";
    detail = "no flights";
  } else if (result?.status === "blocked") {
    tone = "bg-rose-50 text-rose-700 ring-1 ring-rose-200";
    detail = "bot check";
  } else if (result?.status === "error") {
    tone = "bg-rose-50 text-rose-700 ring-1 ring-rose-200";
    detail = "failed";
  }
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!result}
      title={result?.message}
      className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs ${tone} ${active ? "outline-2 outline-brand-600" : ""} disabled:cursor-default`}
    >
      {current && <span className="h-3 w-3 animate-spin rounded-full border-2 border-sky-200 border-t-sky-600" />}
      <span className="font-mono font-bold">
        {r.origin}→{r.destination}
      </span>
      <span>{detail}</span>
    </button>
  );
}

export function SearchResults({ search, airports, goWildOnly, nonstopOnly, onStop }: Props) {
  const [sort, setSort] = useState<SortKey>("goWild");
  const [only, setOnly] = useState<string | null>(null); // filter to one route

  const done = Object.keys(search.results).length;
  const total = search.planned.length;
  const results = Object.values(search.results);
  const multi = total > 1;

  const flights = useMemo(() => {
    const all: Flight[] = results
      .filter((r) => !only || routeKey(r) === only)
      .flatMap((r) => r.flights)
      .filter((f) => (!goWildOnly || f.fares.goWild !== null) && (!nonstopOnly || f.stops === 0));
    // Never show the same flight twice.
    const unique = [...new Map(all.map((f) => [`${f.origin}-${f.destination}-${f.id}`, f])).values()];
    const gwOrInf = (f: Flight) => f.fares.goWild ?? Number.POSITIVE_INFINITY;
    return unique.sort((a, b) =>
      sort === "depart"
        ? a.depart.localeCompare(b.depart)
        : sort === "duration"
          ? a.durationMin - b.durationMin
          : gwOrInf(a) - gwOrInf(b) || a.depart.localeCompare(b.depart),
    );
  }, [results, only, goWildOnly, nonstopOnly, sort]);

  const allGw = results.flatMap((r) => r.flights).filter((f) => f.fares.goWild !== null);
  const destinations = [...new Set(search.planned.map((r) => r.destination))];
  const destLabel = destinations.length === 1 ? airports.get(destinations[0])?.city ?? destinations[0] : `${destinations.length} destinations`;
  const international = results.some((r) => r.isInternational);
  const win = goWildWindow(search.date, international);
  const blocked = results.filter((r) => r.status === "blocked").length;

  return (
    <section className="mt-6 rounded-2xl bg-white p-6 shadow ring-1 ring-slate-200">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">To {destLabel}</h2>
          <p className="text-sm text-slate-500">
            {longDate(search.date)} · {total ? `${done} of ${total} route${total === 1 ? "" : "s"} checked` : "Planning…"}
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          {done > 0 && (
            <span className="rounded-full bg-brand-50 px-3 py-1 font-semibold text-brand-700">
              {allGw.length} GoWild! flight{allGw.length === 1 ? "" : "s"}
              {allGw.length > 0 && ` · from ${money(Math.min(...allGw.map((f) => f.fares.goWild!)))}`}
            </span>
          )}
          {search.running && (
            <button
              type="button"
              onClick={onStop}
              className="rounded-full bg-slate-100 px-3 py-1 font-medium text-slate-700 hover:bg-slate-200"
            >
              Stop
            </button>
          )}
        </div>
      </div>

      {total > 0 && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full bg-brand-500 transition-all" style={{ width: `${(done / total) * 100}%` }} />
        </div>
      )}

      {multi && (
        <div className="mt-4 flex flex-wrap gap-2">
          {search.planned.map((r) => {
            const k = routeKey(r);
            return (
              <RouteChip
                key={k}
                r={r}
                result={search.results[k]}
                current={search.active.includes(k)}
                active={only === k}
                onClick={() => setOnly(only === k ? null : k)}
              />
            );
          })}
        </div>
      )}

      <p className={`mt-4 rounded-lg px-3 py-2 text-xs ${win.inWindow ? "bg-brand-50 text-brand-700" : "bg-amber-50 text-amber-800"}`}>
        {win.text}
      </p>

      {search.error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{search.error}</p>}
      {search.stopped && <p className="mt-3 text-sm text-slate-500">Search stopped. Showing what was found so far.</p>}
      {blocked > 0 && (
        <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          Frontier's bot check stopped {blocked} route{blocked === 1 ? "" : "s"}. Solve it in the Chrome window if it popped up, then search
          again (finished routes come from cache).
        </p>
      )}
      {results.some((r) => r.status === "error") && (
        <p className="mt-3 text-xs text-slate-500">Some routes failed; hover a red chip for details. Page snapshots are in data/debug.</p>
      )}

      <div className="mt-4 flex items-center justify-between">
        <p className="text-sm text-slate-500">
          {flights.length} flight{flights.length === 1 ? "" : "s"}
          {only && (
            <button type="button" className="ml-2 text-brand-700 underline" onClick={() => setOnly(null)}>
              show all routes
            </button>
          )}
        </p>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          Sort by
          <select
            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm"
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
          >
            <option value="goWild">GoWild! price</option>
            <option value="depart">Departure time</option>
            <option value="duration">Duration</option>
          </select>
        </label>
      </div>

      <div className="mt-2">
        {flights.length ? (
          <FlightTable flights={flights} showRoute={multi} />
        ) : (
          <p className="py-6 text-center text-sm text-slate-500">
            {search.running ? "Results appear here as each route finishes…" : done ? "No flights match your filters." : ""}
          </p>
        )}
      </div>
    </section>
  );
}
