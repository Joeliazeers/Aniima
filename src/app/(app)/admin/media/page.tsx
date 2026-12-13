import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { AdminShell, PAGE_LINK } from "@/components/admin/admin-shell";
import { SelectField } from "@/components/admin/fields";
import { MediaTable } from "@/components/admin/media-table";
import { STATUS_LABEL } from "@/components/media/labels";
import { TextField } from "@/components/ui/text-field";
import { mediaTable } from "@/server/admin/media/service";
import { requireAdmin } from "@/server/auth/guards";
import { STATUSES } from "@/server/catalog/browse-query";

export const metadata: Metadata = { title: "Media · Admin · aniima" };

export const instant = false;

// Invalid values are dropped, never a 400 (same as /browse).
const params = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  kind: z.enum(["anime", "manga"]).optional().catch(undefined),
  status: z
    .enum([...STATUSES, "none"])
    .optional()
    .catch(undefined),
  visibility: z.enum(["public", "private"]).optional().catch(undefined),
  before: z.coerce.number().int().positive().optional().catch(undefined),
  deleted: z.literal("1").optional().catch(undefined),
});

const STATUS_OPTIONS = [
  { value: "", label: "Any status" },
  ...STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] ?? s })),
  { value: "none", label: "No status" },
];

export default async function MediaPage({
  searchParams,
}: PageProps<"/admin/media">) {
  await requireAdmin();
  const { deleted, ...query } = params.parse(await searchParams);
  const page = await mediaTable({ ...query, q: query.q || undefined });
  const next = new URLSearchParams(
    Object.entries({ ...query, before: page.next }).flatMap(([k, v]) =>
      v === undefined || v === "" ? [] : [[k, String(v)]],
    ),
  );
  return (
    <AdminShell>
      <div className="grid gap-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight">Media</h2>
          <Link
            href="/admin/media/new"
            className="bg-primary text-on-primary hover:bg-primary-hover inline-flex h-11 items-center rounded-md px-3.5 text-sm font-medium"
          >
            New title
          </Link>
        </div>
        {deleted && (
          <p role="status" className="text-semantic-success text-sm">
            Title deleted.
          </p>
        )}
        <form
          method="get"
          role="search"
          aria-label="Filter titles"
          className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]"
        >
          <TextField
            label="Title or #id"
            name="q"
            type="search"
            defaultValue={query.q}
          />
          <SelectField
            label="Kind"
            name="kind"
            defaultValue={query.kind ?? ""}
            options={[
              { value: "", label: "Anime and manga" },
              { value: "anime", label: "Anime" },
              { value: "manga", label: "Manga" },
            ]}
          />
          <SelectField
            label="Status"
            name="status"
            defaultValue={query.status ?? ""}
            options={STATUS_OPTIONS}
          />
          <SelectField
            label="Visibility"
            name="visibility"
            defaultValue={query.visibility ?? ""}
            options={[
              { value: "", label: "Public and custom" },
              { value: "public", label: "Public" },
              { value: "private", label: "Custom (private)" },
            ]}
          />
          <button type="submit" className={PAGE_LINK}>
            Filter
          </button>
        </form>
        <MediaTable rows={page.rows} />
        {page.next !== undefined && (
          <nav aria-label="Pagination">
            <Link
              href={`/admin/media?${next.toString()}`}
              rel="next"
              className={PAGE_LINK}
            >
              Next page
            </Link>
          </nav>
        )}
      </div>
    </AdminShell>
  );
}
