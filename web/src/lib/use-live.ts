"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { LiveResponse } from "./types";

export interface LiveState {
  rows: LiveResponse["rows"];
  notes: string[];
  fetchedAt: string | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useLive({
  enabled,
  day,
  comps,
  refresh,
}: {
  enabled: boolean;
  day: string;
  comps: string[];
  refresh: number;
}): LiveState {
  const compKey = comps.slice().sort().join(",");
  const [rows, setRows] = useState<LiveResponse["rows"]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    async function load() {
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      try {
        const res = await fetch(
          `/api/live?day=${encodeURIComponent(day)}&comps=${encodeURIComponent(compKey)}`,
          { signal: controller.signal, cache: "no-store" },
        );
        if (!res.ok) throw new Error(`Live feed returned ${res.status}`);
        const data = (await res.json()) as LiveResponse;
        if (cancelled) return;
        setRows(data.rows ?? []);
        setNotes(data.notes ?? []);
        setFetchedAt(data.fetched_at ?? new Date().toISOString());
        setError(null);
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === "AbortError")) return;
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    timer = setInterval(() => void load(), Math.max(30, refresh) * 1000);
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      abort.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, day, compKey, refresh, nonce]);

  const refreshNow = () => {
    setLoading(true);
    setNonce((n) => n + 1);
  };

  return { rows, notes, fetchedAt, loading, error, refresh: refreshNow };
}

export function useLiveGroups(rows: LiveState["rows"]) {
  return useMemo(
    () => ({
      live: rows.filter((r) => r.status === "IN_PLAY"),
      finished: rows.filter((r) => r.status === "FINISHED"),
      upcoming: rows.filter((r) => r.status === "TIMED"),
      other: rows.filter(
        (r) => !["IN_PLAY", "FINISHED", "TIMED"].includes(r.status),
      ),
    }),
    [rows],
  );
}
