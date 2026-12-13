"use client";

import { useEffect, useState } from "react";
import type { MediaCard } from "@/server/catalog/repo";

type SearchStatus = "idle" | "loading" | "ready" | "error";

interface Result {
  /** The normalized query this answer belongs to. */
  query: string;
  items: MediaCard[];
  signedIn: boolean;
  /** Ids of the hits already on the user's list. */
  listed: number[];
  failed: boolean;
}

const EMPTY = { items: [], signedIn: false, listed: [] };

const normalizeQuery = (q: string) => q.trim().replace(/\s+/g, " ");

/**
 * Debounced palette search against /api/search. While a new query is in flight the previous
 * answer stays (`items`), so the list never flashes empty between keystrokes.
 */
export function useCatalogSearch(q: string, debounceMs: number) {
  const query = normalizeQuery(q);
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(query)}`, {
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) return { ...EMPTY, query, failed: true };
          const body = (await res.json()) as Omit<Result, "query" | "failed">;
          return { ...body, query, failed: false };
        })
        .then(setResult)
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          console.error("palette search failed", err);
          setResult({ ...EMPTY, query, failed: true });
        });
    }, debounceMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, debounceMs, attempt]);

  const status: SearchStatus = !query
    ? "idle"
    : result?.query !== query
      ? "loading"
      : result.failed
        ? "error"
        : "ready";
  return {
    query,
    status,
    items: query ? (result?.items ?? []) : [],
    signedIn: result?.signedIn ?? false,
    listed: result?.listed ?? [],
    retry: () => {
      setResult(null);
      setAttempt((n) => n + 1);
    },
  };
}
