import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import {
  DetailListControls,
  DetailListControlsSkeleton,
} from "@/components/list/detail-list-controls";
import { StarIcon } from "@/components/ui/icons";
import type { Kind } from "@/server/catalog/browse-query";
import { getMediaDetail, getSimilar } from "@/server/catalog/detail-service";
import { parseMediaId, slugRedirect } from "@/server/catalog/media-path";
import { slugify } from "@/server/catalog/service";
import type { MediaDetail } from "@/server/catalog/repo";
import { Trailer } from "./trailer";
import { getViewerRegion } from "@/server/profile/region";
import { watchOptions } from "@/server/catalog/streaming";
import { WatchOn, WatchOnSkeleton } from "./watch-on";
import { infoRows } from "./detail-info";
import { RELATION_LABEL } from "./labels";
import { MediaCompact } from "./media-compact";
import { MEDIA_ROW, MediaCard } from "./media-card";
import { mediaPath } from "@/server/catalog/media-path";
import { alternativeTitle, displayTitle } from "@/lib/display-title";

// NSFW stays off until Phase 2 supplies the viewer's setting (same as /browse).
const VIEWER = { includeNsfw: false };

const GRID =
  "grid grid-cols-[7.5rem_1fr] gap-x-4 gap-y-8 md:grid-cols-[11rem_1fr] lg:grid-cols-[15rem_1fr] lg:gap-x-8";
// Phone: cover beside the title, facts and body full width. Desktop: cover and facts in a side column.
const PLAIN_AREAS =
  "[grid-template-areas:'cover_head'_'info_info'_'body_body'] lg:[grid-template-areas:'side_main']";
const BANNER_AREAS =
  "[grid-template-areas:'banner_banner'_'cover_head'_'info_info'_'body_body'] lg:[grid-template-areas:'banner_banner'_'side_main']";

type Params = Promise<{ id: string; slug?: string[] }>;

/** Next awaits `params` at request time, so the whole page streams under one Suspense (cacheComponents). */
export function MediaDetailPage({
  kind,
  params,
}: {
  kind: Kind;
  params: Params;
}) {
  return (
    <main className="mx-auto max-w-screen-xl px-4 py-6 md:px-6">
      <Suspense fallback={<DetailSkeleton />}>
        <DetailView kind={kind} params={params} />
      </Suspense>
    </main>
  );
}

async function resolve(kind: Kind, params: Params) {
  const { id: rawId, slug } = await params;
  const id = parseMediaId(rawId);
  const detail = id ? await getMediaDetail(id, kind, VIEWER) : null;
  return { detail, slug };
}

export async function mediaDetailMetadata(
  kind: Kind,
  params: Params,
): Promise<Metadata> {
  const { detail } = await resolve(kind, params);
  return { title: `${detail ? displayTitle(detail) : "Not found"} · aniima` };
}

async function DetailView({ kind, params }: { kind: Kind; params: Params }) {
  const { detail, slug } = await resolve(kind, params);
  if (!detail) notFound();
  const canonical = slugRedirect(detail, slug);
  if (canonical) redirect(canonical);
  const hasBanner = Boolean(detail.bannerUrl);
  return (
    <article className={`${GRID} ${hasBanner ? BANNER_AREAS : PLAIN_AREAS}`}>
      {detail.bannerUrl && (
        <div className="bg-surface-2 relative [grid-area:banner] -mx-4 mb-0 h-28 overflow-hidden sm:h-40 md:mx-0 md:rounded-lg lg:h-52">
          <Image
            src={detail.bannerUrl}
            alt=""
            fill
            priority
            sizes="(min-width:1280px) 1232px, 100vw"
            className="object-cover"
          />
        </div>
      )}
      <div className="contents lg:block lg:[grid-area:side] lg:space-y-6">
        <Cover detail={detail} priority={!hasBanner} />
        <Info detail={detail} />
      </div>
      <div className="contents lg:block lg:[grid-area:main] lg:space-y-8">
        <Head detail={detail} />
        <Body detail={detail} />
      </div>
    </article>
  );
}

function Cover({
  detail,
  priority,
}: {
  detail: MediaDetail;
  priority: boolean;
}) {
  return (
    <div
      className="bg-surface-2 relative aspect-[2/3] overflow-hidden rounded-sm [grid-area:cover]"
      style={
        detail.coverColor ? { backgroundColor: detail.coverColor } : undefined
      }
    >
      {detail.coverUrl && (
        <Image
          src={detail.coverUrl}
          alt={`Cover of ${displayTitle(detail)}`}
          fill
          priority={priority}
          sizes="(min-width:1024px) 240px, (min-width:768px) 176px, 120px"
          className="object-cover"
        />
      )}
    </div>
  );
}

const NATIVE_LANG: Record<string, string> = { manhwa: "ko", manhua: "zh" };

function Head({ detail }: { detail: MediaDetail }) {
  const alternative = alternativeTitle(detail);
  return (
    // MAL-style: a small PV window at the header's right; it wraps under the titles when there's no room.
    <header className="flex min-w-0 flex-wrap items-start gap-x-6 gap-y-4 [grid-area:head]">
      <div className="min-w-0 flex-[1_1_16rem]">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">
          {displayTitle(detail)}
        </h1>
        {alternative && <p className="text-ink-muted mt-1">{alternative}</p>}
        {detail.titleNative && (
          <p
            lang={NATIVE_LANG[detail.format ?? ""] ?? "ja"}
            className="text-ink-subtle mt-1 text-sm"
          >
            {detail.titleNative}
          </p>
        )}
        {detail.scoreDisplay !== null && (
          <p className="mt-3 inline-flex items-center gap-1.5 text-lg font-semibold tabular-nums">
            <StarIcon className="size-4" />
            <span className="sr-only">Score </span>
            {detail.scoreDisplay.toFixed(2)}
          </p>
        )}
        <div className="mt-4">
          <Suspense fallback={<DetailListControlsSkeleton />}>
            <DetailListControls
              mediaId={detail.id}
              title={displayTitle(detail)}
            />
          </Suspense>
        </div>
        {watchOptions(detail.streamingLinks, displayTitle(detail), null)
          .length > 0 ? (
          <div className="mt-4">
            <Suspense fallback={<WatchOnSkeleton />}>
              <WatchOnForViewer detail={detail} />
            </Suspense>
          </div>
        ) : null}
      </div>
      <Videos detail={detail} />
    </header>
  );
}

/** Per viewer (their region), so it streams in behind the cached page; never shared-cached. */
async function WatchOnForViewer({ detail }: { detail: MediaDetail }) {
  const options = watchOptions(
    detail.streamingLinks,
    displayTitle(detail),
    await getViewerRegion(),
  );
  return options.length ? <WatchOn options={options} /> : null;
}

function Info({ detail }: { detail: MediaDetail }) {
  const rows = infoRows(detail);
  if (!rows.length) return null;
  return (
    <section aria-labelledby="info-heading" className="[grid-area:info]">
      <h2 id="info-heading" className="sr-only">
        Information
      </h2>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3 lg:grid-cols-1">
        {rows.map((row) => (
          <div key={row.label} className="min-w-0">
            <dt className="text-ink-subtle text-xs">{row.label}</dt>
            <dd className="text-ink-muted">{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const PILL =
  "border-border-control text-ink-muted inline-flex min-h-8 items-center rounded-xs border px-3 text-sm";

function Body({ detail }: { detail: MediaDetail }) {
  return (
    <div className="space-y-8 [grid-area:body]">
      {detail.genres.length > 0 && (
        <section aria-labelledby="genres-heading">
          <h2 id="genres-heading" className="sr-only">
            Genres
          </h2>
          <ul className="flex flex-wrap gap-2">
            {detail.genres.map((g) => (
              <li key={g.id}>
                {g.group === "genre" ? (
                  <Link
                    href={`/browse?${new URLSearchParams({
                      ...(detail.kind === "manga" && { kind: "manga" }),
                      genre: slugify(g.name) ?? String(g.id),
                    }).toString()}`}
                    className={`${PILL} hover:bg-surface-2 min-h-11`}
                  >
                    {g.name}
                  </Link>
                ) : (
                  <span className={PILL}>{g.name}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="synopsis-heading">
        <h2 id="synopsis-heading" className="text-lg font-semibold">
          Synopsis
        </h2>
        {detail.synopsis ? (
          <div
            className="text-ink-muted mt-2 max-w-[70ch] leading-relaxed [&_i]:italic"
            // Sanitized at import (server/providers sanitizeSynopsis): only br, i and b survive.
            dangerouslySetInnerHTML={{ __html: detail.synopsis }}
          />
        ) : (
          <p className="text-ink-subtle mt-2">No synopsis yet.</p>
        )}
      </section>
      {detail.tags.length > 0 && (
        <section aria-labelledby="tags-heading">
          <h2 id="tags-heading" className="text-lg font-semibold">
            Tags
          </h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {detail.tags.map((t) => (
              <li
                key={t.name}
                className="bg-surface-1 text-ink-muted rounded-xs px-2 py-1 text-xs"
              >
                {t.name}
              </li>
            ))}
          </ul>
        </section>
      )}
      <Relations relations={detail.relations} />
      <Suspense>
        <Similar detail={detail} />
      </Suspense>
    </div>
  );
}

/** Titles with the same feel (docs/plan/05). Streams in behind the page; no row when nothing is close. */
async function Similar({ detail }: { detail: MediaDetail }) {
  const items = await getSimilar(detail.id, detail.kind, VIEWER);
  if (!items.length) return null;
  return (
    <section aria-labelledby="similar-heading">
      <h2 id="similar-heading" className="text-lg font-semibold">
        Similar {detail.kind === "anime" ? "anime" : "manga"}
      </h2>
      <ul className={`${MEDIA_ROW} mt-2`}>
        {items.map((media) => (
          <MediaCard key={media.id} media={media} priority={false} />
        ))}
      </ul>
    </section>
  );
}

/** MAL's PVs first (decided 2026-10-20); AniList's single trailer when MAL has none. */
function Videos({ detail }: { detail: MediaDetail }) {
  const videos = detail.malVideos?.length
    ? detail.malVideos
    : detail.trailerYoutubeId
      ? [{ youtubeId: detail.trailerYoutubeId, title: "Trailer" }]
      : [];
  if (!videos.length) return null;
  return (
    <section
      aria-labelledby="trailer-heading"
      className="w-full sm:w-72 lg:w-80"
    >
      <h2 id="trailer-heading" className="text-ink-subtle mb-1.5 text-xs">
        {videos.length > 1 ? "Trailers" : "Trailer"}
      </h2>
      <Trailer videos={videos} title={displayTitle(detail)} />
    </section>
  );
}

function Relations({ relations }: { relations: MediaDetail["relations"] }) {
  if (!relations.length) return null;
  const groups = Map.groupBy(relations, (r) => r.relation);
  return (
    <section aria-labelledby="related-heading">
      <h2 id="related-heading" className="text-lg font-semibold">
        Related
      </h2>
      <div className="mt-2 space-y-4">
        {[...groups].map(([relation, list]) => (
          <div key={relation}>
            <h3 className="text-ink-subtle text-xs">
              {RELATION_LABEL[relation] ?? relation}
            </h3>
            <ul className="mt-1">
              {list.map(({ media }) => (
                <li key={media.id}>
                  <Link
                    href={mediaPath(media)}
                    className="hover:bg-surface-2 -mx-2 flex min-h-14 items-center gap-3 rounded-md px-2 py-2"
                  >
                    <MediaCompact media={media} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Same grid as the page, so nothing shifts when the title arrives (CLS < 0.05, docs/plan/07). */
function DetailSkeleton() {
  const bar = "bg-surface-2 rounded-xs motion-safe:animate-pulse";
  return (
    // min-h-dvh: the footer stays below the fold until the page streams in (CLS).
    <div aria-busy className={`${GRID} ${PLAIN_AREAS} min-h-dvh`}>
      <div className="contents lg:block">
        <div className={`${bar} aspect-[2/3] [grid-area:cover]`} />
      </div>
      <div className="contents lg:block lg:[grid-area:main] lg:space-y-8">
        <div className="space-y-3 [grid-area:head]">
          <div className={`${bar} h-8 w-4/5`} />
          <div className={`${bar} h-4 w-2/5`} />
        </div>
        <div className="space-y-2 [grid-area:body]">
          <div className={`${bar} h-4 w-full`} />
          <div className={`${bar} h-4 w-11/12`} />
          <div className={`${bar} h-4 w-3/5`} />
        </div>
      </div>
    </div>
  );
}
