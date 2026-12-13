import { useCallback, useRef, useState } from "react";
import type { RouteResult } from "@gowilder/shared";

export interface PlannedRoute {
  origin: string;
  destination: string;
}

export interface SearchState {
  date: string;
  planned: PlannedRoute[];
  /** Routes skipped because Frontier has no flights on that date. */
  skipped: PlannedRoute[];
  results: Record<string, RouteResult>;
  /** Routes loading right now (several run in parallel). */
  active: string[];
  running: boolean;
  /** Searches in front of this one (when several people use the app). null = it is this search's turn. */
  ahead: number | null;
  stopped: boolean;
  error: string | null;
}

export const routeKey = (r: PlannedRoute) => `${r.origin}-${r.destination}`;

/** Streams a multi-route search from /api/search and collects results as they arrive. */
export function useSearch() {
  const [state, setState] = useState<SearchState | null>(null);
  const sourceRef = useRef<EventSource | null>(null);

  const stop = useCallback(() => {
    sourceRef.current?.close();
    sourceRef.current = null;
    setState((s) => (s && s.running ? { ...s, running: false, stopped: true, active: [] } : s));
  }, []);

  const start = useCallback(
    (origins: string[], destinations: string[], date: string) => {
      sourceRef.current?.close();
      setState({ date, planned: [], skipped: [], results: {}, active: [], running: true, ahead: null, stopped: false, error: null });

      const q = new URLSearchParams({ origins: origins.join(","), destinations: destinations.join(","), date });
      const es = new EventSource(`/api/search?${q}`);
      sourceRef.current = es;
      let finished = false;

      es.addEventListener("queued", (e) => {
        const { ahead } = JSON.parse((e as MessageEvent).data) as { ahead: number };
        setState((s) => s && { ...s, ahead });
      });
      es.addEventListener("problem", (e) => {
        // The server refused or couldn't start this search (too busy, too many of your searches, etc.).
        const data = (e as MessageEvent).data;
        if (!data) return;
        finished = true;
        es.close();
        setState((s) => s && { ...s, running: false, active: [], error: (JSON.parse(data) as { message: string }).message });
      });
      es.addEventListener("plan", (e) => {
        const { routes, skipped } = JSON.parse((e as MessageEvent).data) as {
          routes: PlannedRoute[];
          skipped?: PlannedRoute[];
        };
        setState((s) => s && { ...s, ahead: null, planned: routes, skipped: skipped ?? [] });
      });
      es.addEventListener("start", (e) => {
        const r = JSON.parse((e as MessageEvent).data) as PlannedRoute;
        setState((s) => s && { ...s, active: [...s.active, routeKey(r)] });
      });
      es.addEventListener("route", (e) => {
        const r = JSON.parse((e as MessageEvent).data) as RouteResult;
        setState(
          (s) =>
            s && { ...s, results: { ...s.results, [routeKey(r)]: r }, active: s.active.filter((k) => k !== routeKey(r)) },
        );
      });
      es.addEventListener("done", () => {
        finished = true;
        es.close();
        setState((s) => s && { ...s, running: false, active: [] });
      });
      es.onerror = () => {
        if (finished) return;
        es.close();
        setState(
          (s) => s && { ...s, running: false, active: [], error: "Lost connection to the GoWilder server. Is it still running?" },
        );
      };
    },
    [],
  );

  return { state, start, stop };
}
