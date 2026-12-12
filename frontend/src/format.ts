export function time(iso: string) {
  const [, hm] = iso.split("T");
  const [h, m] = hm.split(":").map(Number);
  const ampm = h >= 12 ? "PM" : "AM";
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${ampm}`;
}

export function duration(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

export function money(v: number | null) {
  return v === null ? "—" : `$${v.toFixed(2)}`;
}

export function longDate(isoDate: string) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

export function todayISO() {
  return new Date().toLocaleDateString("en-CA");
}

export function addDays(isoDate: string, n: number) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(y, m - 1, d + n).toLocaleDateString("en-CA");
}

export function daysBetween(fromISO: string, toISO: string) {
  const [a, b] = [fromISO, toISO].map((s) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  });
  return Math.round((b - a) / 86_400_000);
}
