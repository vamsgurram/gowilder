import { useMemo, useRef, useState } from "react";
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
    tone = gw ? "bg-brand-50 text-brand-700 ring-1 ring-brand-100" : "bg-surface text-slate-600 ring-1 ring-slate-200";
    detail = gw ? `${gw} GoWild! · ${money(low)}` : "no GoWild!";
  } else if (result?.status === "no-flights") {
    tone = "bg-surface text-slate-400 ring-1 ring-slate-200";
    detail = "no flights";
  } else if (result?.status === "paused") {
    tone = "bg-amber-50 text-amber-700 ring-1 ring-amber-200";
    detail = "paused";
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

interface DestSummary {
  code: string;
  active: boolean;
  routes: RouteResult[];
  pending: number;
  goWildCount: number;
  cheapestGoWild: number | null;
  cheapestOther: number | null;
  nonstopGoWild: boolean;
  goWildFrom: string[];
}

function summarizeDestinations(search: SearchState): DestSummary[] {
  const by = new Map<string, DestSummary>();
  for (const r of search.planned) {
    const d = by.get(r.destination) ?? {
      code: r.destination,
      active: false,
      routes: [],
      pending: 0,
      goWildCount: 0,
      cheapestGoWild: null,
      cheapestOther: null,
      nonstopGoWild: false,
      goWildFrom: [],
    };
    const res = search.results[routeKey(r)];
    if (search.active.includes(routeKey(r))) d.active = true;
    if (!res) d.pending++;
    else {
      d.routes.push(res);
      for (const f of res.flights) {
        const gw = f.fares.goWild;
        const other = f.fares.discountDen ?? f.fares.standard;
        if (gw !== null) {
          d.goWildCount++;
          d.cheapestGoWild = d.cheapestGoWild === null ? gw : Math.min(d.cheapestGoWild, gw);
          if (f.stops === 0) d.nonstopGoWild = true;
          if (!d.goWildFrom.includes(f.origin)) d.goWildFrom.push(f.origin);
        }
        if (other !== null) d.cheapestOther = d.cheapestOther === null ? other : Math.min(d.cheapestOther, other);
      }
    }
    by.set(r.destination, d);
  }
  // GoWild! by price, then checked-without-GoWild!, then still searching, then couldn't check.
  const failed = (d: DestSummary) =>
    !d.pending && d.routes.length > 0 && d.routes.every((r) => r.status === "blocked" || r.status === "error" || r.status === "paused");
  const rank = (d: DestSummary) =>
    d.cheapestGoWild ?? (failed(d) ? 3e6 : d.pending ? 2e6 : 1e6 + (d.cheapestOther ?? 0));
  return [...by.values()].sort((a, b) => rank(a) - rank(b) || a.code.localeCompare(b.code));
}

function DestinationCard({ d, airport, active, onClick }: { d: DestSummary; airport?: Airport; active: boolean; onClick: () => void }) {
  const loading = d.pending > 0 && !d.routes.length;
  const searching = loading && d.active;
  const hasGw = d.cheapestGoWild !== null;
  const note = searching
    ? "searching…"
    : loading
      ? "waiting…"
      : hasGw
        ? `${d.goWildCount} GoWild! · from ${d.goWildFrom.join(", ")}${d.nonstopGoWild ? " · nonstop" : ""}`
        : d.routes.some((r) => r.status === "paused")
          ? "not checked yet"
          : d.routes.some((r) => r.status === "blocked" || r.status === "error")
            ? "couldn't check"
            : "no GoWild!";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!d.routes.length}
      className={`group relative flex flex-col overflow-hidden rounded-xl p-3.5 text-left transition duration-200 ${
        hasGw
          ? "glow-soft bg-gradient-to-br from-brand-50 to-surface-2 hover:-translate-y-0.5 hover:glow"
          : "bg-surface-2 ring-1 ring-slate-200 hover:ring-slate-400"
      } ${active ? "glow -translate-y-0.5" : ""} ${!d.routes.length ? "opacity-50" : ""} disabled:cursor-default`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="font-display text-xl font-extrabold tracking-wider">{d.code}</span>
        {searching && <span className="mt-1 h-3 w-3 animate-spin rounded-full border-2 border-slate-300 border-t-brand-500" />}
      </div>
      <span className="truncate text-xs text-slate-500">{airport?.city ?? d.code}</span>
      <div className="mt-3 font-mono text-2xl font-bold leading-none tracking-tight">
        {hasGw ? (
          <span className="text-brand-700">{money(d.cheapestGoWild)}</span>
        ) : (
          <span className="text-slate-400">{d.cheapestOther !== null ? money(d.cheapestOther) : "—"}</span>
        )}
      </div>
      <span className={`mt-1.5 text-[11px] ${hasGw ? "text-brand-700/80" : "text-slate-500"}`}>{note}</span>
    </button>
  );
}

export function SearchResults({ search, airports, goWildOnly, nonstopOnly, onStop }: Props) {
  const [sort, setSort] = useState<SortKey>("goWild");
  const [only, setOnly] = useState<string | null>(null); // filter to one route
  const [onlyDest, setOnlyDest] = useState<string | null>(null); // filter to one destination (Anywhere)
  const [limit, setLimit] = useState(100); // keep huge Anywhere tables fast
  const tableRef = useRef<HTMLDivElement>(null);

  const done = Object.keys(search.results).length;
  const total = search.planned.length;
  const results = Object.values(search.results);
  const multi = total > 1;

  const flights = useMemo(() => {
    const all: Flight[] = results
      .filter((r) => (!only || routeKey(r) === only) && (!onlyDest || r.destination === onlyDest))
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
  }, [results, only, onlyDest, goWildOnly, nonstopOnly, sort]);

  const allGw = results.flatMap((r) => r.flights).filter((f) => f.fares.goWild !== null);
  const destinations = [...new Set(search.planned.map((r) => r.destination))];
  const anywhere = destinations.length > 1;
  const destSummaries = useMemo(() => (anywhere ? summarizeDestinations(search) : []), [anywhere, search]);
  const withGw = destSummaries.filter((d) => d.cheapestGoWild !== null).length;
  const heading = destinations.length > 15 ? "Anywhere" : destinations.length > 1 ? `To ${destinations.join(" · ")}` : `To ${airports.get(destinations[0])?.city ?? destinations[0]}`;
  const international = results.some((r) => r.isInternational);
  const win = goWildWindow(search.date, international);
  const blocked = results.filter((r) => r.status === "blocked").length;
  const paused = results.filter((r) => r.status === "paused").length;

  return (
    <section className="mt-6 rounded-2xl bg-surface/90 p-6 shadow-2xl shadow-black/40 ring-1 ring-slate-200 backdrop-blur">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold uppercase tracking-widest">{heading}</h2>
          <p className="text-sm text-slate-500">
            {longDate(search.date)} ·{" "}
            {total
              ? `${done} of ${total} route${total === 1 ? "" : "s"} checked`
              : search.running
                ? "Checking which routes fly that day…"
                : "No routes fly that day"}
            {search.skipped.length > 0 && ` · ${search.skipped.length} skipped (no flights that day)`}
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

      {anywhere && (
        <div className="mt-4">
          <p className="mb-2 text-sm text-slate-600">
            {withGw} of {destinations.length} destinations have GoWild! seats. Tap one to see its flights.
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {destSummaries.map((d) => (
              <DestinationCard
                key={d.code}
                d={d}
                airport={airports.get(d.code)}
                active={onlyDest === d.code}
                onClick={() => {
                  const next = onlyDest === d.code ? null : d.code;
                  setOnlyDest(next);
                  if (next) requestAnimationFrame(() => tableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
                }}
              />
            ))}
          </div>
        </div>
      )}

      {multi && !anywhere && (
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
      {paused > 0 && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Frontier started refusing searches, so {paused} route{paused === 1 ? " was" : "s were"} not checked. Search again in a few
          minutes: the routes already checked come from cache and it picks up where it stopped.
        </p>
      )}
      {blocked > 0 && (
        <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          Frontier's bot check stopped {blocked} route{blocked === 1 ? "" : "s"}. Search again in a few minutes
          (finished routes come from cache).
        </p>
      )}
      {results.some((r) => r.status === "error") && (
        <p className="mt-3 text-xs text-slate-500">
          Some routes couldn't be checked, usually because Frontier is limiting how many searches it answers. Search again in a
          few minutes; finished routes come from cache.
        </p>
      )}

      <div ref={tableRef} className="mt-4 flex scroll-mt-4 items-center justify-between">
        <p className="text-sm text-slate-500">
          {flights.length} flight{flights.length === 1 ? "" : "s"}
          {onlyDest && ` to ${airports.get(onlyDest)?.city ?? onlyDest}`}
          {(only || onlyDest) && (
            <button
              type="button"
              className="ml-2 text-brand-700 underline"
              onClick={() => {
                setOnly(null);
                setOnlyDest(null);
              }}
            >
              show all
            </button>
          )}
        </p>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          Sort by
          <select
            className="rounded-lg border border-slate-300 bg-surface px-2 py-1 text-sm"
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
          <>
            <FlightTable flights={flights.slice(0, limit)} showRoute={multi} />
            {flights.length > limit && (
              <button
                type="button"
                onClick={() => setLimit(limit + 100)}
                className="mt-3 w-full rounded-xl bg-slate-100 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200"
              >
                Show more ({flights.length - limit} left)
              </button>
            )}
          </>
        ) : (
          <p className="py-6 text-center text-sm text-slate-500">
            {search.running ? "Results appear here as each route finishes…" : done ? "No flights match your filters." : ""}
          </p>
        )}
      </div>
    </section>
  );
}
