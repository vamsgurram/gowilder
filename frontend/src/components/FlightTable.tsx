import type { Fares, Flight } from "@gowilder/shared";
import { duration, money, time } from "../format";

const COLUMNS: Array<{ key: keyof Fares; label: string }> = [
  { key: "goWild", label: "GoWild!" },
  { key: "discountDen", label: "Discount Den" },
  { key: "standard", label: "Standard" },
];

function SeatsBadge({ n }: { n: number | null }) {
  if (n === null) return null;
  return (
    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">{n} left</span>
  );
}

function StopsCell({ f }: { f: Flight }) {
  if (f.stops === 0) return <span className="font-medium text-brand-700">Nonstop</span>;
  return (
    <div className="space-y-0.5">
      <div>
        {f.stops} stop{f.stops > 1 ? "s" : ""} <span className="font-mono text-slate-500">{f.via.join(", ")}</span>
      </div>
      <div className="flex flex-wrap gap-1">
        <span className="text-xs text-slate-500">{duration(f.longestLayoverMin)} layover</span>
        {f.overnight && (
          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">Overnight</span>
        )}
      </div>
    </div>
  );
}

export function FlightTable({ flights, showRoute = false }: { flights: Flight[]; showRoute?: boolean }) {
  // Cheapest per column, for highlighting.
  const cheapest = Object.fromEntries(
    COLUMNS.map(({ key }) => {
      const vals = flights.map((f) => f.fares[key]).filter((v): v is number => v !== null);
      return [key, vals.length ? Math.min(...vals) : null];
    }),
  ) as Record<keyof Fares, number | null>;

  return (
    <ul className="space-y-2.5">
      {flights.map((f) => {
        const gw = f.fares.goWild !== null;
        return (
          <li
            key={`${f.origin}-${f.destination}-${f.id}`}
            className={`grid items-center gap-4 rounded-xl px-4 py-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,2fr)] ${
              gw ? "glow-soft bg-gradient-to-r from-brand-50 to-surface-2" : "bg-surface-2 ring-1 ring-slate-200"
            }`}
          >
            <div>
              {showRoute && (
                <div className="mb-1 font-display text-xs font-bold tracking-widest text-slate-500">
                  {f.origin} <span className="text-brand-500">→</span> {f.destination}
                </div>
              )}
              <div className="font-mono text-lg font-bold tracking-tight">
                {time(f.depart)} <span className="text-slate-400">→</span> {time(f.arrive)}
                {f.nextDayArrival && <sup className="ml-0.5 text-[10px] text-rose-600">+1</sup>}
              </div>
              <div className="font-mono text-xs text-slate-500">
                {duration(f.durationMin)} · {f.legs.map((l) => l.flightNumber).join(" / ")}
              </div>
            </div>
            <div className="text-sm">
              <StopsCell f={f} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              {COLUMNS.map(({ key }) => {
                const v = f.fares[key];
                const best = v !== null && v === cheapest[key];
                const isGw = key === "goWild" && v !== null;
                return (
                  <div
                    key={key}
                    className={`rounded-lg px-2.5 py-2 text-right ${
                      isGw ? "glow bg-brand-600/90 text-slate-50" : "bg-slate-100 ring-1 ring-slate-200"
                    }`}
                  >
                    <div className={`text-[10px] font-semibold uppercase tracking-wider ${isGw ? "text-slate-50/80" : "text-slate-500"}`}>
                      {key === "goWild" ? "GoWild!" : key === "discountDen" ? "Discount Den" : "Standard"}
                    </div>
                    <div
                      className={`font-mono text-lg font-bold tabular-nums ${
                        v === null ? "text-slate-300" : best && !isGw ? "text-brand-700" : ""
                      }`}
                    >
                      {money(v)}
                    </div>
                    <SeatsBadge n={f.seatsLeft[key as "goWild" | "discountDen" | "standard"]} />
                  </div>
                );
              })}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
