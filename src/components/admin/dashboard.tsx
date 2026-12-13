import { retryJob } from "@/app/(app)/admin/actions";
import { STATUS_LABEL } from "@/components/media/labels";
import { config } from "@/config";
import type { dashboard } from "@/server/admin/service";
import {
  AdminSection,
  adminTime,
  TABLE,
  TABLE_PANEL,
  TD,
  TH,
} from "./admin-shell";
import { RetryButton } from "./retry-button";

// Admin → Dashboard (DESIGN.md "Admin"; 04 §4.2): counts, queues, recent imports, failed jobs.

type Data = Awaited<ReturnType<typeof dashboard>>;

const RELEASE = [...Object.keys(STATUS_LABEL), "none"];
const RELEASE_LABEL: Record<string, string> = {
  ...STATUS_LABEL,
  none: "No status",
};
const KIND_LABEL = { anime: "Anime", manga: "Manga" } as const;
const n = (value: number | undefined) => (value ?? 0).toLocaleString("en-US");

function duration(from: Date, to: Date | null) {
  if (!to) return "running";
  const minutes = Math.round((to.getTime() - from.getTime()) / 60_000);
  if (minutes < 1) return "< 1 min";
  return minutes < 60
    ? `${String(minutes)} min`
    : `${String(Math.floor(minutes / 60))} h ${String(minutes % 60)} min`;
}

export function Dashboard({ counts, queues, imports, failed }: Data) {
  return (
    <div className="grid gap-12">
      <AdminSection title="Catalog">
        <div className={TABLE_PANEL} tabIndex={0}>
          <table className={TABLE}>
            <thead>
              <tr>
                <th className={TH}>Kind</th>
                {RELEASE.map((s) => (
                  <th key={s} className={`${TH} text-right`}>
                    {RELEASE_LABEL[s]}
                  </th>
                ))}
                <th className={`${TH} text-right`}>Public total</th>
                <th className={`${TH} text-right`}>Custom</th>
              </tr>
            </thead>
            <tbody>
              {counts.map(({ kind, perStatus, custom }) => (
                <tr key={kind}>
                  <th scope="row" className={`${TD} font-medium`}>
                    {KIND_LABEL[kind]}
                  </th>
                  {RELEASE.map((s) => (
                    <td key={s} className={`${TD} text-right`}>
                      {n(perStatus[s])}
                    </td>
                  ))}
                  <td className={`${TD} text-right font-medium`}>
                    {n(Object.values(perStatus).reduce((a, b) => a + b, 0))}
                  </td>
                  <td className={`${TD} text-right`}>{n(custom)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AdminSection>

      <AdminSection title="Queues">
        <div className={TABLE_PANEL} tabIndex={0}>
          <table className={TABLE}>
            <thead>
              <tr>
                <th className={TH}>Queue</th>
                <th className={`${TH} text-right`}>Waiting</th>
                <th className={`${TH} text-right`}>Running</th>
                <th className={`${TH} text-right`}>Failed</th>
              </tr>
            </thead>
            <tbody>
              {queues.map((q) => (
                <tr key={q.name}>
                  <th scope="row" className={`${TD} font-normal`}>
                    {q.name}
                  </th>
                  <td className={`${TD} text-right`}>{n(q.ready)}</td>
                  <td className={`${TD} text-right`}>{n(q.active)}</td>
                  <td
                    className={`${TD} text-right ${q.failed ? "text-danger" : ""}`}
                  >
                    {n(q.failed)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AdminSection>

      <AdminSection title="Recent imports">
        {imports.length === 0 ? (
          <p className="text-ink-subtle text-sm">No import has run yet.</p>
        ) : (
          <div className={TABLE_PANEL} tabIndex={0}>
            <table className={TABLE}>
              <thead>
                <tr>
                  <th className={TH}>Run</th>
                  <th className={TH}>Provider</th>
                  <th className={TH}>Started</th>
                  <th className={TH}>Took</th>
                  {[
                    "Inserted",
                    "Updated",
                    "Skipped",
                    "Failed",
                    "Conflicts",
                  ].map((h) => (
                    <th key={h} className={`${TH} text-right`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {imports.map((run) => (
                  <tr key={run.id}>
                    <th scope="row" className={`${TD} font-normal`}>
                      #{run.id} {run.notes.job ?? run.kind}
                    </th>
                    <td className={TD}>{run.provider}</td>
                    <td className={TD}>{adminTime.format(run.startedAt)}</td>
                    <td className={TD}>
                      {duration(run.startedAt, run.finishedAt)}
                    </td>
                    <td className={`${TD} text-right`}>{n(run.inserted)}</td>
                    <td className={`${TD} text-right`}>{n(run.updated)}</td>
                    <td className={`${TD} text-right`}>{n(run.skipped)}</td>
                    <td
                      className={`${TD} text-right ${run.failed ? "text-danger" : ""}`}
                    >
                      {n(run.failed)}
                    </td>
                    <td className={`${TD} text-right`}>
                      {n(run.notes.conflicts?.length)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminSection>

      <AdminSection title="Failed jobs">
        {failed.length === 0 ? (
          <p className="text-ink-subtle text-sm">
            No failed jobs in the last {config.admin.failedJobsDays} days.
          </p>
        ) : (
          <ul className="bg-surface-1 border-hairline divide-hairline divide-y rounded-lg border">
            {failed.map((job) => (
              <li
                key={job.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {job.name}
                    <span className="text-ink-subtle font-normal">
                      {" · "}
                      {adminTime.format(job.failedAt)}
                    </span>
                  </p>
                  <p className="text-ink-muted truncate text-sm">
                    {job.error?.split("\n")[0] ?? "No error message"}
                  </p>
                </div>
                {job.retryable ? (
                  <form action={retryJob}>
                    <input type="hidden" name="id" value={job.id} />
                    <RetryButton
                      label={`Retry ${job.name}, failed ${adminTime.format(job.failedAt)}`}
                    />
                  </form>
                ) : (
                  <p className="text-ink-subtle text-xs">
                    A user job: the user starts it again.
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </AdminSection>
    </div>
  );
}
