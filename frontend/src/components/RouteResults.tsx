import type { Airport, RouteResult } from "@gowilder/shared";
import { goWildWindow } from "../gowild";
import { longDate, money } from "../format";
import { FlightTable } from "./FlightTable";

interface Props {
  result: RouteResult;
  airports: Map<string, Airport>;
  goWildOnly: boolean;
  nonstopOnly: boolean;
}

export function RouteResults({ result, airports, goWildOnly, nonstopOnly }: Props) {
  const o = airports.get(result.origin);
  const d = airports.get(result.destination);
  const flights = result.flights.filter(
    (f) => (!goWildOnly || f.fares.goWild !== null) && (!nonstopOnly || f.stops === 0),
  );
  const gw = result.flights.filter((f) => f.fares.goWild !== null);
  const cheapestGw = gw.length ? Math.min(...gw.map((f) => f.fares.goWild!)) : null;
  const win = goWildWindow(result.date, result.isInternational);

  return (
    <section className="mt-6 rounded-2xl bg-white p-6 shadow ring-1 ring-slate-200">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">
            <span className="font-mono">{result.origin}</span> → <span className="font-mono">{result.destination}</span>
          </h2>
          <p className="text-sm text-slate-500">
            {o?.city} to {d?.city} · {longDate(result.date)}
            {result.cached && " · from cache"}
          </p>
        </div>
        {result.status === "ok" && (
          <div className="flex gap-2 text-sm">
            <span className="rounded-full bg-brand-50 px-3 py-1 font-semibold text-brand-700">
              {gw.length} GoWild! flight{gw.length === 1 ? "" : "s"}
              {cheapestGw !== null && ` · from ${money(cheapestGw)}`}
            </span>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">{result.flights.length} total</span>
          </div>
        )}
      </div>

      <p
        className={`mt-3 rounded-lg px-3 py-2 text-xs ${win.inWindow ? "bg-brand-50 text-brand-700" : "bg-amber-50 text-amber-800"}`}
      >
        {win.text}
      </p>

      <div className="mt-4">
        {result.status === "ok" &&
          (flights.length ? (
            <FlightTable flights={flights} />
          ) : (
            <p className="text-sm text-slate-500">No flights match your filters.</p>
          ))}
        {result.status === "no-flights" && <p className="text-sm text-slate-500">Frontier shows no flights on this date.</p>}
        {result.status === "blocked" && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            Frontier's bot check stopped this search. If a Chrome window is open on your Mac, solve the check there, then
            search again. ({result.message})
          </p>
        )}
        {result.status === "error" && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            Couldn't load this route: {result.message} A page snapshot was saved in data/debug.
          </p>
        )}
      </div>
    </section>
  );
}
