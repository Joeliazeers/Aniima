import {
  STATUS_ICON,
  STATUS_TEXT,
  statusLabel,
} from "@/components/list/status";
import { LIST_STATUSES, type ListStatus } from "@/server/list/rules";
import type { KindStats } from "@/server/profile/service";

// Profile stat parts (docs/plan/06 StatTile, StatusBar, ScoreHistogram). Values are always text; color and
// bar length only repeat what the text says (WCAG 1.4.1).

const BAR_COLOR: Record<ListStatus, string> = {
  current: "bg-ribbon-current",
  completed: "bg-ribbon-completed",
  planning: "bg-ribbon-planning",
  paused: "bg-ribbon-paused",
  dropped: "bg-ribbon-dropped",
};

const number = new Intl.NumberFormat("en-US");

function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="bg-surface-1 rounded-md px-4 py-3">
      <dt className="text-ink-subtle text-xs">{label}</dt>
      <dd className="mt-0.5 text-xl font-semibold tabular-nums">{value}</dd>
      {hint && <dd className="text-ink-subtle text-xs">{hint}</dd>}
    </div>
  );
}

/** A 6px proportional bar plus a legend with each status's icon, name and count. */
function StatusBar({
  kind,
  counts,
  total,
}: {
  kind: "anime" | "manga";
  counts: KindStats["perStatus"];
  total: number;
}) {
  return (
    <div>
      <div
        aria-hidden
        className="bg-surface-2 flex h-1.5 overflow-hidden rounded-full"
      >
        {LIST_STATUSES.map((s) => {
          const n = counts[s] ?? 0;
          return n > 0 ? (
            <span
              key={s}
              className={BAR_COLOR[s]}
              style={{ width: `${String((n / total) * 100)}%` }}
            />
          ) : null;
        })}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {LIST_STATUSES.map((s) => {
          const Icon = STATUS_ICON[s];
          return (
            <li key={s} className="inline-flex items-center gap-1.5">
              <Icon className={`size-3.5 ${STATUS_TEXT[s]}`} />
              <span className="text-ink-muted">{statusLabel(s, kind)}</span>
              <span className="font-medium tabular-nums">
                {number.format(counts[s] ?? 0)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ScoreHistogram({ histogram }: { histogram: number[] }) {
  const max = Math.max(...histogram, 1);
  return (
    <ol className="grid grid-cols-10 gap-1.5" aria-label="Score distribution">
      {histogram.map((n, i) => (
        <li key={i} className="grid justify-items-center gap-1">
          <span className="sr-only">{`Score ${String(i + 1)}: ${String(n)} ${n === 1 ? "title" : "titles"}`}</span>
          <span aria-hidden className="text-ink-subtle text-xs tabular-nums">
            {n}
          </span>
          <span
            aria-hidden
            className="bg-surface-2 flex h-16 w-full items-end overflow-hidden rounded-xs"
          >
            <span
              className="bg-ink-muted w-full"
              style={{ height: `${String((n / max) * 100)}%` }}
            />
          </span>
          <span aria-hidden className="text-ink-muted text-xs tabular-nums">
            {i + 1}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function KindStatsSection({
  kind,
  stats,
}: {
  kind: "anime" | "manga";
  stats: KindStats;
}) {
  const anime = kind === "anime";
  const heading = anime ? "Anime" : "Manga";
  if (stats.total === 0)
    return (
      <section aria-labelledby={`${kind}-stats`}>
        <h2 id={`${kind}-stats`} className="text-lg font-semibold">
          {heading}
        </h2>
        <p className="text-ink-muted mt-2 text-sm">
          Nothing on the {anime ? "anime" : "manga"} list yet.
        </p>
      </section>
    );
  return (
    <section
      aria-labelledby={`${kind}-stats`}
      className="grid gap-5 [&>*]:min-w-0"
    >
      <h2 id={`${kind}-stats`} className="text-lg font-semibold">
        {heading}
      </h2>
      <StatusBar kind={kind} counts={stats.perStatus} total={stats.total} />
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Entries" value={number.format(stats.total)} />
        {anime ? (
          <>
            <StatTile
              label="Episodes watched"
              value={number.format(stats.progress)}
            />
            <StatTile
              label="Days watched"
              value={stats.daysWatched.toFixed(1)}
            />
          </>
        ) : (
          <>
            <StatTile
              label="Chapters read"
              value={number.format(stats.progress)}
            />
            <StatTile
              label="Volumes read"
              value={number.format(stats.volumes)}
            />
          </>
        )}
        <StatTile
          label="Mean score"
          value={stats.meanScore === null ? "–" : stats.meanScore.toFixed(2)}
        />
      </dl>
      {stats.meanScore !== null && (
        <ScoreHistogram histogram={stats.histogram} />
      )}
      {stats.topGenres.length > 0 && (
        <div>
          <h3 className="text-ink-subtle mb-2 text-xs">Top genres</h3>
          <ul className="flex flex-wrap gap-2">
            {stats.topGenres.map((g) => (
              <li
                key={g.name}
                className="border-border-control text-ink-muted rounded-xs border px-3 py-1 text-sm"
              >
                {g.name} <span className="tabular-nums">{g.n}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
