import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin/admin-shell";
import { DeleteMedia } from "@/components/admin/delete-media";
import { MediaForm } from "@/components/admin/media-form";
import { mediaForEdit } from "@/server/admin/media/service";
import { requireAdmin } from "@/server/auth/guards";
import { mediaPath, parseMediaId } from "@/server/catalog/media-path";
import { synopsisForEditing } from "@/server/providers/sanitize";

export const metadata: Metadata = {
  title: "Edit title · Admin · aniima",
};

export const instant = false;

const PROVIDER = {
  anilist: "AniList",
  mal: "MyAnimeList",
  offline_db: "the offline DB",
} as const;
const EXTERNAL_URL: Partial<
  Record<string, (kind: string, id: number) => string>
> = {
  anilist: (kind, id) => `https://anilist.co/${kind}/${String(id)}`,
  mal: (kind, id) => `https://myanimelist.net/${kind}/${String(id)}`,
  anidb: (_kind, id) => `https://anidb.net/anime/${String(id)}`,
  kitsu: (kind, id) => `https://kitsu.app/${kind}/${String(id)}`,
};

export default async function EditMediaPage({
  params,
  searchParams,
}: PageProps<"/admin/media/[id]">) {
  await requireAdmin();
  const id = parseMediaId((await params).id);
  const found = id === null ? null : await mediaForEdit(id);
  if (!found) notFound();
  const { media: m, externalIds, owner, listed, genres } = found;
  const created = (await searchParams).created === "1";
  const ids = externalIds.filter((e) => e.provider !== "offline_db");

  return (
    <AdminShell>
      <div className="grid gap-8">
        <div className="grid gap-2">
          <h2 className="text-lg font-semibold tracking-tight">
            {m.titleRomaji}{" "}
            <span className="text-ink-subtle text-sm font-normal">
              {m.kind === "anime" ? "Anime" : "Manga"} · #{m.id}
            </span>
          </h2>
          {created && (
            <p role="status" className="text-semantic-success text-sm">
              Created.
            </p>
          )}
          <p className="text-ink-muted max-w-[70ch] text-sm">
            {owner
              ? `${PROVIDER[owner]} owns this title: your changes last until ${PROVIDER[owner]}'s record changes.`
              : m.visibility === "private"
                ? "A user's custom entry: no provider refreshes it."
                : "Added by hand: no provider refreshes it."}{" "}
            {m.visibility === "public" && (
              <Link
                href={mediaPath(m)}
                className="text-link underline underline-offset-4"
              >
                Open title
              </Link>
            )}
          </p>
          {ids.length > 0 && (
            <ul
              aria-label="External IDs"
              className="text-ink-subtle flex flex-wrap gap-x-4 text-xs"
            >
              {ids.map((e) => {
                const url = EXTERNAL_URL[e.provider]?.(e.kind, e.externalId);
                const label = `${e.provider} ${e.kind} ${String(e.externalId)}`;
                return (
                  <li key={label} className="min-h-11 content-center">
                    {url ? (
                      <a
                        href={url}
                        className="text-link inline-flex min-h-11 items-center"
                        rel="noreferrer"
                        target="_blank"
                      >
                        {label}
                      </a>
                    ) : (
                      label
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <MediaForm
          // Only the form's fields cross to the client (not search_doc, owner_id, scores).
          initial={{
            id: m.id,
            kind: m.kind,
            titleRomaji: m.titleRomaji,
            titleEnglish: m.titleEnglish,
            titleNative: m.titleNative,
            synonyms: m.synonyms,
            format: m.format,
            status: m.status,
            season: m.season,
            seasonYear: m.seasonYear,
            startDate: m.startDate,
            endDate: m.endDate,
            startYear: m.startYear,
            episodes: m.episodes,
            durationMin: m.durationMin,
            chapters: m.chapters,
            volumes: m.volumes,
            genreIds: m.genreIds,
            synopsis: synopsisForEditing(m.synopsis),
            coverUrl: m.coverUrl,
            bannerUrl: m.bannerUrl,
            isNsfw: m.isNsfw,
          }}
          genres={genres}
        />
        <DeleteMedia id={m.id} title={m.titleRomaji} listed={listed} />
      </div>
    </AdminShell>
  );
}
