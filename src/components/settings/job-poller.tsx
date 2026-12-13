"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** While a job runs, re-render the page from the server every `intervalMs` (plan 03: polled every 2 s). */
export function JobPoller({
  active,
  intervalMs,
}: {
  active: boolean;
  intervalMs: number;
}) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      router.refresh();
    }, intervalMs);
    return () => {
      clearInterval(timer);
    };
  }, [active, intervalMs, router]);
  return null;
}
