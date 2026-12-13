import { statusLabel } from "@/components/list/status";
import { cx } from "@/components/ui/cx";
import {
  AlertIcon,
  CheckIcon,
  SpinnerIcon,
  WarningIcon,
} from "@/components/ui/icons";
import { config } from "@/config";
import type { JobView, StatusCounts } from "@/server/mal/jobs-view";
import { LIST_STATUSES } from "@/server/list/rules";
import { JobPoller } from "./job-poller";
import { SettingRow } from "./setting-row";

// user_job status (docs/plan/09 Phase 4): the newest import and sync, polled while one runs.

const when = new Intl.DateTimeFormat("en-US", {
  timeZone: config.timezone,
  dateStyle: "medium",
  timeStyle: "short",
});

const STATE: Record<
  JobView["state"],
  { label: string; icon: typeof CheckIcon; tone: string }
> = {
  queued: {
    label: "Waiting to start",
    icon: SpinnerIcon,
    tone: "text-ink-subtle",
  },
  running: { label: "Running", icon: SpinnerIcon, tone: "text-info" },
  succeeded: { label: "Done", icon: CheckIcon, tone: "text-semantic-success" },
  partial: {
    label: "Done, with problems",
    icon: WarningIcon,
    tone: "text-warning",
  },
  failed: { label: "Failed", icon: AlertIcon, tone: "text-danger" },
};

function title(job: JobView) {
  if (job.kind === "mal_import") return `Import from ${job.site}`;
  return job.report && "phase" in job.report && job.report.phase === "preview"
    ? "Sync preview"
    : "Sync to MyAnimeList";
}

function PerStatus({
  kind,
  counts,
}: {
  kind: "anime" | "manga";
  counts: StatusCounts;
}) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (!total) return null;
  return (
    <div>
      <dt className="text-ink-subtle text-xs">
        {kind === "anime" ? "Anime" : "Manga"} · {total}
      </dt>
      <dd className="text-sm">
        {LIST_STATUSES.filter((s) => counts[s])
          .map((s) => `${statusLabel(s, kind)} ${String(counts[s])}`)
          .join(" · ")}
      </dd>
    </div>
  );
}

function Summary({ job }: { job: JobView }) {
  const r = job.report;
  if (!r) return null;
  if ("message" in r) return <p className="text-sm">{r.message}</p>;
  if ("source" in r)
    return (
      <div className="grid gap-2">
        <p className="text-sm">
          Added {r.inserted} · updated {r.updated} · kept {r.kept}
          {r.kept > 0 &&
            (r.source === "xml" ? " (already on your list)" : " (newer here)")}
          {r.failed > 0 && ` · ${String(r.failed)} couldn't be imported`}
          {r.skippedInFile > 0 &&
            ` · ${String(r.skippedInFile)} unreadable ${r.skippedInFile === 1 ? "row" : "rows"} in the file`}
        </p>
        <dl className="grid gap-1">
          <PerStatus kind="anime" counts={r.perStatus.anime} />
          <PerStatus kind="manga" counts={r.perStatus.manga} />
        </dl>
      </div>
    );
  if (r.phase === "preview")
    return <p className="text-sm">The preview is shown under Sync to MAL.</p>;
  return (
    <p className="text-sm">
      Sent {r.pushed} {r.pushed === 1 ? "change" : "changes"} to MAL
      {r.failed > 0 && ` · ${String(r.failed)} refused`}
      {r.policy === "local_wins" && " · conflicts: your list won"}
    </p>
  );
}

function Job({ job }: { job: JobView }) {
  const state = STATE[job.state];
  const Icon = state.icon;
  const working = job.state === "queued" || job.state === "running";
  return (
    <li className="border-hairline grid gap-3 border-t py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="text-sm font-medium">{title(job)}</h3>
        <span
          className={cx("inline-flex items-center gap-1.5 text-sm", state.tone)}
        >
          <Icon
            className={cx("size-4", working && "motion-safe:animate-spin")}
          />
          {state.label}
        </span>
      </div>
      {job.state === "running" &&
        (job.total > 0 ? (
          <div className="grid gap-1">
            <progress
              value={job.done}
              max={job.total}
              aria-label={`${title(job)} progress`}
              className="[&::-moz-progress-bar]:bg-ink-muted [&::-webkit-progress-bar]:bg-surface-2 [&::-webkit-progress-value]:bg-ink-muted h-1.5 w-full overflow-hidden rounded-full"
            />
            <span className="text-ink-subtle text-xs tabular-nums">
              {job.done} / {job.total} entries
            </span>
          </div>
        ) : (
          <p className="text-ink-muted text-sm">
            Reading your list from {job.site}…
          </p>
        ))}
      <Summary job={job} />
      {job.errorCount > 0 && (
        <details className="text-sm">
          <summary className="text-link min-h-11 cursor-pointer content-center">
            {job.errorCount} {job.errorCount === 1 ? "entry" : "entries"} with a
            problem
          </summary>
          <ul className="text-ink-muted mt-1 grid gap-1">
            {job.errors.map((e) => (
              <li key={`${e.kind}:${String(e.malId)}`}>
                {e.title ??
                  `${e.provider === "anilist" ? "AniList" : "MAL"} ${e.kind} ${String(e.malId)}`}
                {": "}
                {e.error}
              </li>
            ))}
            {job.errorCount > job.errors.length && (
              <li>and {job.errorCount - job.errors.length} more</li>
            )}
          </ul>
        </details>
      )}
      <p className="text-ink-subtle text-xs">
        {job.finishedAt
          ? `Finished ${when.format(job.finishedAt)}`
          : `Started ${when.format(job.createdAt)}`}
      </p>
    </li>
  );
}

/** Settings > MyAnimeList, the Activity row: the newest job in one line, every recent one under Details. */
export function JobStatus({
  jobs,
  active,
}: {
  jobs: JobView[];
  active: boolean;
}) {
  const [latest] = jobs;
  if (!latest) return null;
  const state = STATE[latest.state];
  const Icon = state.icon;
  const working = latest.state === "queued" || latest.state === "running";
  return (
    <SettingRow
      label="Activity"
      labelId="mal-jobs"
      info="Imports and syncs run in the background, so you can leave this page. The newest ones show here."
      note={
        <details className="-mt-1">
          <summary className="text-link min-h-11 w-fit cursor-pointer content-center text-sm">
            Details
          </summary>
          <ul className="pb-2">
            {jobs.map((job) => (
              <Job key={job.id} job={job} />
            ))}
          </ul>
        </details>
      }
    >
      {/* Only state changes are announced, not every progress tick. */}
      <p aria-live="polite" className="sr-only">
        {jobs.map((j) => `${title(j)}: ${STATE[j.state].label}`).join(". ")}
      </p>
      <span className="text-ink-muted text-sm">{title(latest)}</span>
      <span
        className={cx("inline-flex items-center gap-1.5 text-sm", state.tone)}
      >
        <Icon className={cx("size-4", working && "motion-safe:animate-spin")} />
        {state.label}
        {latest.state === "running" && latest.total > 0 && (
          <span className="tabular-nums">
            {" "}
            · {latest.done} / {latest.total}
          </span>
        )}
      </span>
      <JobPoller active={active} intervalMs={config.mal.syncPollMs} />
    </SettingRow>
  );
}
