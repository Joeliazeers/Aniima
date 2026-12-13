"use client";

import { useEffect, useState } from "react";
import { cx } from "@/components/ui/cx";
import { SpinnerIcon } from "@/components/ui/icons";

const TICK_MS = 30_000;
const MS_PER_HOUR = 3_600_000;
const RING_RADIUS = 6;
const RING = 2 * Math.PI * RING_RADIUS;

/**
 * DESIGN.md `cooldown-button`: ready → generating → waiting with the absolute time. The server's
 * claim is the limit; this only shows it, counting down on the client from `nextAvailableAt` (no polling).
 */
export function CooldownButton({
  nextAvailableAt,
  waitingAtRender,
  pending,
  onGenerate,
  timeZone,
  cooldownHours,
}: {
  /** ISO time, null = never generated. */
  nextAvailableAt: string | null;
  /** The server's view at render time, so the first client render matches it. */
  waitingAtRender: boolean;
  pending: boolean;
  onGenerate: () => void;
  timeZone: string;
  cooldownHours: number;
}) {
  const next = nextAvailableAt ? new Date(nextAvailableAt).getTime() : null;
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
    };
    tick();
    const timer = setInterval(tick, TICK_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);
  const waiting = now === null ? waitingAtRender : next !== null && next > now;
  const [announce, setAnnounce] = useState("");
  const [wasWaiting, setWasWaiting] = useState(waiting);
  if (wasWaiting !== waiting) {
    setWasWaiting(waiting);
    if (!waiting) setAnnounce("New picks are ready to generate.");
  }

  const live = (
    <span aria-live="polite" className="sr-only">
      {announce}
    </span>
  );
  if (waiting && next !== null) {
    const at = new Date(next);
    const time = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
    }).format(at);
    const full = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(at);
    const left =
      now === null
        ? 1
        : Math.min(1, (next - now) / (cooldownHours * MS_PER_HOUR));
    return (
      <>
        <button
          type="button"
          aria-disabled="true"
          title={`Available ${full}`}
          className="bg-surface-1 border-border-control text-ink inline-flex h-11 cursor-default items-center gap-2 rounded-md border px-3.5 text-sm font-medium"
        >
          <svg viewBox="0 0 16 16" aria-hidden className="size-4 -rotate-90">
            <circle
              cx="8"
              cy="8"
              r={RING_RADIUS}
              fill="none"
              strokeWidth="2"
              className="stroke-hairline-strong"
            />
            <circle
              cx="8"
              cy="8"
              r={RING_RADIUS}
              fill="none"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray={`${String(RING * left)} ${String(RING)}`}
              className="stroke-ink-muted"
            />
          </svg>
          Next picks at {time}
        </button>
        {live}
      </>
    );
  }
  return (
    <>
      <button
        type="button"
        aria-busy={pending}
        onClick={() => {
          if (!pending) onGenerate();
        }}
        className={cx(
          "bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed inline-flex h-11 items-center gap-2 rounded-md px-3.5 text-sm font-medium transition-colors duration-120 ease-out motion-reduce:transition-none",
          pending && "cursor-progress",
        )}
      >
        {pending && <SpinnerIcon className="size-4 motion-safe:animate-spin" />}
        {pending ? "Generating…" : "Generate picks"}
      </button>
      {live}
    </>
  );
}
