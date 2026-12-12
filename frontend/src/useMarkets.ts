import { useEffect, useState } from "react";
import type { MarketsResponse } from "@gowilder/shared";

export function useMarkets() {
  const [data, setData] = useState<MarketsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/markets")
      .then(async (r) => {
        if (!r.ok) throw new Error(`Server returned ${r.status}`);
        return (await r.json()) as MarketsResponse;
      })
      .then((d) => !cancelled && setData(d))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, []);

  return { data, error, loading: !data && !error };
}
