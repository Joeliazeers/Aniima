import Link from "next/link";
import type { AuditEntity, AuditRow } from "@/server/admin/service";
import { cx } from "@/components/ui/cx";
import { CheckIcon } from "@/components/ui/icons";
import { adminTime, PAGE_LINK } from "./admin-shell";

// Admin → Audit log (DESIGN.md "Admin"): newest first, a diff per entry, filter by entity.

const ENTITY_FILTERS: { id: AuditEntity | undefined; label: string }[] = [
  { id: undefined, label: "All" },
  { id: "media", label: "Media" },
  { id: "user", label: "Users" },
  { id: "job", label: "Jobs" },
];

const ACTION_LABEL: Record<AuditRow["action"], string> = {
  create: "created",
  update: "edited",
  delete: "deleted",
  retry: "retried",
  disable: "disabled",
  enable: "enabled",
  reset_password: "reset the password of",
  reset_cooldown: "reset the recommendation cooldown of",
  merge: "merged duplicates into",
  promote: "promoted to the public catalog",
  run: "started",
};

const href = (entity?: AuditEntity, before?: number) => {
  const params = new URLSearchParams();
  if (entity) params.set("entity", entity);
  if (before !== undefined) params.set("before", String(before));
  const query = params.toString();
  return query ? `/admin/audit?${query}` : "/admin/audit";
};

const shown = (value: unknown) =>
  value === null || value === undefined || value === ""
    ? "—"
    : typeof value === "string"
      ? value
      : JSON.stringify(value);

function Target({ row }: { row: AuditRow }) {
  if (row.entity === "media")
    return row.label ? (
      <Link
        href={`/admin/media/${row.entityId}`}
        className="text-link underline underline-offset-4"
      >
        {row.label}
      </Link>
    ) : (
      <span>media #{row.entityId}</span>
    );
  if (row.entity === "user")
    return <span>{row.label ?? "a deleted user"}</span>;
  return <span>{row.entityId.split("/")[0]} job</span>;
}

export function AuditLog({
  rows,
  entity,
  next,
}: {
  rows: AuditRow[];
  entity?: AuditEntity;
  next?: number;
}) {
  return (
    <div className="grid gap-4">
      <nav aria-label="Filter by type" className="flex flex-wrap gap-x-2">
        {ENTITY_FILTERS.map((f) => (
          <Link
            key={f.label}
            href={href(f.id)}
            aria-current={f.id === entity ? "page" : undefined}
            className="group inline-flex min-h-11 shrink-0 items-center"
          >
            {/* The house chip (ui/chip.tsx), as a link: the filter lives in the URL. */}
            <span
              className={cx(
                "border-border-control inline-flex h-8 items-center gap-1.5 rounded-xs border px-3 text-sm transition-colors duration-120 ease-out motion-reduce:transition-none",
                f.id === entity
                  ? "bg-surface-3 text-ink"
                  : "text-ink-muted group-hover:bg-surface-2",
              )}
            >
              {f.id === entity && <CheckIcon className="size-4 shrink-0" />}
              {f.label}
            </span>
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="text-ink-subtle text-sm">Nothing recorded yet.</p>
      ) : (
        <ol className="bg-surface-1 border-hairline divide-hairline divide-y rounded-lg border">
          {rows.map((row) => {
            const fields = Object.entries(row.diff);
            return (
              <li key={row.id} className="px-3 py-2 text-sm">
                <p>
                  <span className="font-medium">
                    {row.actor ? `@${row.actor}` : "A deleted admin"}
                  </span>{" "}
                  {ACTION_LABEL[row.action]} <Target row={row} />
                  <time
                    dateTime={row.at.toISOString()}
                    className="text-ink-subtle ml-2 text-xs whitespace-nowrap"
                  >
                    {adminTime.format(row.at)}
                  </time>
                </p>
                {fields.length > 0 && (
                  <details className="mt-1">
                    <summary className="text-ink-subtle min-h-11 cursor-pointer content-center text-xs">
                      {fields.length === 1
                        ? "1 field"
                        : `${String(fields.length)} fields`}
                    </summary>
                    <dl className="grid gap-1 pb-2 text-xs">
                      {fields.map(([field, [before, after]]) => (
                        <div key={field} className="flex flex-wrap gap-x-2">
                          <dt className="text-ink-subtle">{field}</dt>
                          <dd className="break-all">
                            <del className="text-ink-muted">
                              {shown(before)}
                            </del>
                            {" → "}
                            <ins className="no-underline">{shown(after)}</ins>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {next !== undefined && (
        <nav aria-label="Pagination">
          <Link href={href(entity, next)} rel="next" className={PAGE_LINK}>
            Older entries
          </Link>
        </nav>
      )}
    </div>
  );
}
