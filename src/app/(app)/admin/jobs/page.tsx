import type { Metadata } from "next";
import { runJob } from "@/app/(app)/admin/actions";
import {
  AdminSection,
  adminTime,
  AdminShell,
} from "@/components/admin/admin-shell";
import { ToolForm } from "@/components/admin/tool-form";
import { requireAdmin } from "@/server/auth/guards";
import { jobStatuses } from "@/server/admin/tools/service";

export const metadata: Metadata = { title: "Jobs · Admin · aniima" };

export const instant = false;

export default async function JobsPage() {
  await requireAdmin();
  const jobs = await jobStatuses();
  return (
    <AdminShell>
      <AdminSection title="Jobs">
        <p className="text-ink-muted max-w-[70ch] text-sm">
          Start a catalog job now instead of waiting for its schedule. The
          worker runs it; progress and failures show on the dashboard. Importers
          only run on the server.
        </p>
        <ul className="grid max-w-3xl gap-4">
          {jobs.map((job) => (
            <li
              key={job.name}
              className="bg-surface-1 border-hairline grid gap-2 rounded-lg border p-4"
            >
              <h3 className="text-base font-semibold tracking-tight">
                {job.label}
              </h3>
              <p className="text-ink-muted text-sm">{job.hint}</p>
              <p className="text-ink-subtle text-xs">
                {job.cron ? `Schedule: ${job.cron}` : "Manual only"}
                {" · "}
                <LastRun last={job.last} />
              </p>
              <ToolForm
                action={runJob}
                hidden={{ name: job.name }}
                label="Run"
                confirm={
                  "heavy" in job
                    ? `${job.label} takes a long time and uses the provider quota. Start it?`
                    : undefined
                }
              />
            </li>
          ))}
        </ul>
      </AdminSection>
    </AdminShell>
  );
}

type Last = Awaited<ReturnType<typeof jobStatuses>>[number]["last"];

function LastRun({ last }: { last: Last }) {
  if (!last) return "no run in the last weeks";
  if (last.state === "failed")
    return (
      <span className="text-danger">
        failed {last.completedAt && adminTime.format(last.completedAt)}
        {last.error && `: ${last.error}`}
      </span>
    );
  if (last.state === "completed")
    return `last run ${last.completedAt ? adminTime.format(last.completedAt) : ""}`;
  return last.state === "active" ? "running now" : "waiting for the worker";
}
