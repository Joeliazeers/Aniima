import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/admin-shell";
import { MediaForm } from "@/components/admin/media-form";
import { genresForForm } from "@/server/admin/media/service";
import { requireAdmin } from "@/server/auth/guards";

export const metadata: Metadata = { title: "New title · Admin · aniima" };

export const instant = false;

const EMPTY = {
  kind: "anime",
  titleRomaji: "",
  titleEnglish: null,
  titleNative: null,
  synonyms: [],
  format: null,
  status: null,
  season: null,
  seasonYear: null,
  startDate: null,
  endDate: null,
  startYear: null,
  episodes: null,
  durationMin: null,
  chapters: null,
  volumes: null,
  genreIds: [],
  synopsis: null,
  coverUrl: null,
  bannerUrl: null,
  isNsfw: false,
} as const;

/** A hand-made title (no provider has it yet). Quick add is the fast path when one does. */
export default async function NewMediaPage() {
  await requireAdmin();
  return (
    <AdminShell>
      <div className="grid gap-6">
        <h2 className="text-lg font-semibold tracking-tight">New title</h2>
        <MediaForm
          initial={{ ...EMPTY, synonyms: [], genreIds: [] }}
          genres={await genresForForm()}
        />
      </div>
    </AdminShell>
  );
}
