import type { Fares, Flight } from "@gowilder/shared";
import { duration, money, time } from "../format";

const COLUMNS: Array<{ key: keyof Fares; label: string; dot: string; edge: string; text: string }> = [
  { key: "goWild", label: "GoWild!", dot: "bg-brand-500", edge: "border-brand-500", text: "text-brand-700" },
  { key: "discountDen", label: "Discount Den", dot: "bg-sky-400", edge: "border-sky-400", text: "text-sky-300" },
  { key: "standard", label: "Standard", dot: "bg-violet-400", edge: "border-violet-400", text: "text-violet-300" },
];

/** One legend for the three price tiles, instead of repeating the names on every flight. */
export function FareLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-500">
      <span className="uppercase tracking-wider">Prices</span>
      {COLUMNS.map((c) => (
        <span key={c.key} className="inline-flex items-center gap-1.5 text-slate-600">
          <span className={`h-2.5 w-2.5 rounded-sm ${c.dot}`} />
          {c.label}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5 text-slate-600">
        <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-0.5 font-mono text-[9px] font-extrabold text-slate-50">
          3
        </span>
        seats left
      </span>
    </div>
  );
}

/** Seats left, as a small amber circle on the tile's corner. */
function SeatsBadge({ n }: { n: number | null }) {
  if (n === null) return null;
  return (
    <span
      title={`${n} seat${n === 1 ? "" : "s"} left`}
      className="absolute -left-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1 font-mono text-[11px] font-extrabold leading-none text-slate-50 ring-2 ring-surface-2"
    >
      {n}
    </span>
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
    <div>
    <div className="mb-3 flex md:justify-end">
      <FareLegend />
    </div>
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
              {COLUMNS.map(({ key, label, edge, text }) => {
                const v = f.fares[key];
                const best = v !== null && v === cheapest[key];
                const isGw = key === "goWild" && v !== null;
                return (
                  <div
                    key={key}
                    title={label}
                    className={`relative rounded-lg border-l-[3px] px-2.5 py-2 text-right ${
                      isGw ? `glow bg-brand-600/90 text-slate-50 ${edge}` : `bg-slate-100 ring-1 ring-slate-200 ${edge}`
                    } ${v === null ? "opacity-50" : ""}`}
                  >
                    <div
                      className={`font-mono text-base font-bold tabular-nums md:text-lg ${
                        v === null ? "text-slate-400" : isGw ? "" : best ? text : ""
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
    </div>
  );
}
