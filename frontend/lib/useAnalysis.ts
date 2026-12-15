"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { buildQuery, fetchJson } from "./api";

type QueryValue = string | number | boolean | undefined | null;

/**
 * Runs a backend analysis endpoint, keeps loading/error state and re-runs
 * whenever the page calls `run()` (for example from the Run Analysis button).
 */
export function useAnalysis<T>(path: string, params: Record<string, QueryValue>, autoRun = true) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ranAt, setRanAt] = useState<Date | null>(null);
  const query = buildQuery(params);
  const queryRef = useRef(query);
  queryRef.current = query;
  const controllerRef = useRef<AbortController | null>(null);

  const run = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const result = await fetchJson<T>(`${path}${queryRef.current}`, controller.signal);
      setData(result);
      setRanAt(new Date());
    } catch (caught) {
      if ((caught as Error).name === "AbortError") return;
      setError((caught as Error).message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    if (!autoRun) return;
    void run();
    return () => controllerRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { data, loading, error, run, ranAt };
}
