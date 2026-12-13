import type { Metadata } from "next";
import { AdminSection, AdminShell } from "@/components/admin/admin-shell";
import { BulkImportForm } from "@/components/admin/bulk-import-form";
import { config } from "@/config";
import { requireAdmin } from "@/server/auth/guards";

export const metadata: Metadata = {
  title: "Bulk import · Admin · aniima",
};

export const instant = false;

export default async function BulkPage() {
  await requireAdmin();
  return (
    <AdminShell>
      <AdminSection title="Bulk import">
        <div className="text-ink-muted grid max-w-[70ch] gap-2 text-sm">
          <p>
            Add many hand-made titles at once. Each row follows the media form:
            the same fields and the same checks. A title already in the catalog
            (same kind and romaji title) is refused.
          </p>
          <p>
            <strong className="text-ink">JSON:</strong> an array of objects, for
            example{" "}
            <code>
              [
              {`{"kind":"anime","titleRomaji":"Example","format":"TV","startDate":"2027-04-01"}`}
              ]
            </code>
            . <strong className="text-ink">CSV:</strong> a header row of field
            names (
            <code>
              kind,titleRomaji,titleEnglish,format,status,season,seasonYear,startDate,endDate,startYear,episodes,durationMin,chapters,volumes,genreIds,synopsis,coverUrl,bannerUrl,isNsfw,synonyms
            </code>
            ). Only <code>kind</code> and <code>titleRomaji</code> are required.
            Separate several <code>genreIds</code> or <code>synonyms</code> with{" "}
            <code>|</code>.
          </p>
        </div>
        <BulkImportForm maxRows={config.admin.bulkMaxRows} />
      </AdminSection>
    </AdminShell>
  );
}
