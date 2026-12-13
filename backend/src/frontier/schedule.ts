import { config } from "../config.js";
import { frontierBrowser } from "./browser.js";

/** Frontier's route calendar: which dates a route has no flights. */
interface Schedule {
  disabled: Set<string>; // YYYY-MM-DD
  lastAvailable: string | null; // YYYY-MM-DD
}

const TTL_MS = 24 * 60 * 60 * 1000; // schedules rarely change; look each route up at most once a day
const cache = new Map<string, { value: Schedule; expiresAt: number }>();

/** "12/3/2026" -> "2026-12-03" */
export function usDateToIso(s: string): string {
  const [m, d, y] = s.split("/").map(Number);
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function parseSchedule(body: unknown): Schedule | null {
  const c = (body as { calendarSelectableDays?: { disabledDates?: string[]; lastAvailableDate?: string } })
    ?.calendarSelectableDays;
  if (!c || !Array.isArray(c.disabledDates)) return null;
  return {
    disabled: new Set(c.disabledDates.map(usDateToIso)),
    lastAvailable: c.lastAvailableDate ? c.lastAvailableDate.slice(0, 10) : null,
  };
}

export function fliesOn(s: Schedule, date: string) {
  return !s.disabled.has(date) && (!s.lastAvailable || date <= s.lastAvailable);
}

/**
 * Split routes into ones that have flights on `date` and ones that don't, using Frontier's
 * RetrieveSchedule calendar (two at a time, gently paced, cached for a day). If the lookup fails,
 * the route is kept, so nothing is ever skipped by mistake.
 */
export async function pruneBySchedule<T extends { origin: string; destination: string }>(
  routes: T[],
  date: string,
): Promise<{ keep: T[]; skipped: T[] }> {
  if (config.fareSource === "fixture" || !config.scheduleCheck || !routes.length) return { keep: routes, skipped: [] };

  const key = (r: T) => `${r.origin}-${r.destination}`;
  const missing = routes.filter((r) => !((cache.get(key(r))?.expiresAt ?? 0) > Date.now()));
  if (missing.length) {
    try {
      const bodies = await frontierBrowser.fetchJsonBatch(
        missing.map(
          (r) =>
            `/Flight/RetrieveSchedule?calendarSelectableDays.Origin=${r.origin}&calendarSelectableDays.Destination=${r.destination}`,
        ),
      );
      bodies.forEach((b, i) => {
        const s = parseSchedule(b);
        if (s) cache.set(key(missing[i]), { value: s, expiresAt: Date.now() + TTL_MS });
      });
    } catch {
      /* keep everything if the calendar can't be read */
    }
  }

  const keep: T[] = [];
  const skipped: T[] = [];
  for (const r of routes) {
    const s = cache.get(key(r))?.value;
    (s && !fliesOn(s, date) ? skipped : keep).push(r);
  }
  return { keep, skipped };
}
