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
    <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">{n} left</span>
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
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
            {showRoute && <th className="py-2 pr-3 font-semibold">Route</th>}
            <th className="py-2 pr-3 font-semibold">Flight</th>
            <th className="py-2 pr-3 font-semibold">Stops</th>
            {COLUMNS.map((c) => (
              <th key={c.key} className={`py-2 pr-3 text-right font-semibold ${c.key === "goWild" ? "text-brand-700" : ""}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {flights.map((f) => {
            const gw = f.fares.goWild !== null;
            return (
              <tr key={`${f.origin}-${f.destination}-${f.id}`} className={`border-b border-slate-100 align-top ${gw ? "bg-brand-50/60" : ""}`}>
                {showRoute && (
                  <td className="py-3 pr-3 font-mono font-bold whitespace-nowrap">
                    {f.origin}
                    <span className="text-slate-400">→</span>
                    {f.destination}
                  </td>
                )}
                <td className="py-3 pr-3">
                  <div className="font-semibold">
                    {time(f.depart)} → {time(f.arrive)}
                    {f.nextDayArrival && <sup className="ml-0.5 text-[10px] text-rose-600">+1</sup>}
                  </div>
                  <div className="text-xs text-slate-500">
                    {duration(f.durationMin)} · {f.legs.map((l) => l.flightNumber).join(" / ")}
                  </div>
                </td>
                <td className="py-3 pr-3">
                  <StopsCell f={f} />
                </td>
                {COLUMNS.map(({ key }) => {
                  const v = f.fares[key];
                  const best = v !== null && v === cheapest[key];
                  return (
                    <td key={key} className="py-3 pr-3 text-right tabular-nums">
                      {key === "goWild" && v !== null ? (
                        <span className="inline-flex items-center rounded-lg bg-brand-600 px-2 py-1 font-bold text-white">
                          {money(v)}
                        </span>
                      ) : (
                        <span className={v === null ? "text-slate-300" : best ? "font-semibold text-brand-700" : ""}>
                          {money(v)}
                        </span>
                      )}
                      {key === "goWild" && <SeatsBadge n={f.seatsLeft.goWild} />}
                      {key === "discountDen" && <SeatsBadge n={f.seatsLeft.discountDen} />}
                      {key === "standard" && <SeatsBadge n={f.seatsLeft.standard} />}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
