import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { config } from "@/config";
import { EntryCards, HomeRow, RowSkeleton } from "@/components/home/home-row";
import { CardActions } from "@/components/list/card-actions";
import { SEASON_LABEL } from "@/components/media/labels";
import { MediaCard } from "@/components/media/media-card";
import { RecHero } from "@/components/recs/rec-hero";
import { PlayIcon } from "@/components/ui/icons";
import { requireUser } from "@/server/auth/guards";
import { trendingThisSeason } from "@/server/catalog/browse-service";
import { entryRows, listStatesFor, recentEntries } from "@/server/list/service";
import { getTopPick } from "@/server/recs/service";
import { displayTitle } from "@/lib/display-title";

export const metadata: Metadata = { title: "Home · aniima" };

const SECONDARY =
  "bg-surface-1 border-border-control hover:bg-surface-2 inline-flex min-h-11 items-center rounded-md border px-4 text-sm font-medium";

/**
 * /home, the signed-in landing (DESIGN.md "Home"): "+1" on the first screen, then the latest pick, this
 * season and recent changes. User data is read per request; each section streams on its own.
 */
export default function HomePage() {
  return (
    <main className="mx-auto grid max-w-screen-2xl grid-cols-1 gap-10 px-4 py-6 md:px-6">
      <h1 className="sr-only">Home</h1>
      <Suspense fallback={<RowSkeleton />}>
        <ContinueRows />
      </Suspense>
      <Suspense
        fallback={
          <div className="bg-surface-2 h-64 rounded-lg motion-safe:animate-pulse" />
        }
      >
        <TopPick />
      </Suspense>
      <Suspense fallback={<RowSkeleton />}>
        <ThisSeason />
      </Suspense>
      <Suspense fallback={<RowSkeleton />}>
        <RecentlyUpdated />
      </Suspense>
    </main>
  );
}

async function ContinueRows() {
  const user = await requireUser();
  const size = config.home.rowSize;
  const [watching, reading, season] = await Promise.all([
    entryRows(user.id, { kind: "anime", status: "current" }, size),
    entryRows(user.id, { kind: "manga", status: "current" }, size),
    trendingThisSeason(),
  ]);
  if (watching.length === 0 && reading.length === 0) {
    const label = `${SEASON_LABEL[season.season] ?? season.season} ${String(season.year)}`;
    return (
      <section className="py-6 text-center">
        <PlayIcon className="text-ink-subtle mx-auto size-12" />
        <h2 className="mt-4 text-xl font-semibold">Nothing on the go</h2>
        <p className="text-ink-muted mt-1">This season has a few good ones.</p>
        <Link
          href={`/browse?year=${String(season.year)}&season=${season.season}`}
          className={`${SECONDARY} mt-4`}
        >
          Browse {label}
        </Link>
      </section>
    );
  }
  return (
    <>
      {watching.length > 0 && (
        <HomeRow
          id="continue-watching"
          heading="Continue watching"
          seeAll="/list"
        >
          <EntryCards rows={watching} eager />
        </HomeRow>
      )}
      {reading.length > 0 && (
        <HomeRow
          id="continue-reading"
          heading="Continue reading"
          seeAll="/list?kind=manga"
        >
          <EntryCards rows={reading} eager={watching.length === 0} />
        </HomeRow>
      )}
    </>
  );
}

async function TopPick() {
  const user = await requireUser();
  const pick = await getTopPick(user.id);
  if (!pick)
    return (
      <section
        aria-labelledby="top-pick"
        className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3"
      >
        <div>
          <h2 id="top-pick" className="text-lg font-semibold tracking-tight">
            Picks that explain themselves
          </h2>
          <p className="text-ink-muted text-sm">
            Anime and manga chosen from your list, each with its reason.
          </p>
        </div>
        <Link href="/discover" className={SECONDARY}>
          Open Discover
        </Link>
      </section>
    );
  const states = await listStatesFor(user.id, [pick.item.id]);
  return (
    <div className="[&>section]:mt-0">
      <RecHero
        item={pick.item}
        kind={pick.kind}
        state={states.get(pick.item.id)}
      />
      <p className="mt-2 text-right">
        <Link
          href={`/discover?kind=${pick.kind}`}
          className="text-link -mr-2 inline-flex min-h-11 items-center px-2 text-sm font-medium underline-offset-4 hover:underline"
        >
          See all {pick.kind} picks
        </Link>
      </p>
    </div>
  );
}

async function ThisSeason() {
  const user = await requireUser();
  const season = await trendingThisSeason();
  // The row is shared-cached; the viewer's list state is read per request, for these cards only.
  const states = await listStatesFor(
    user.id,
    season.items.map((m) => m.id),
  );
  const label = `${SEASON_LABEL[season.season] ?? season.season} ${String(season.year)}`;
  return (
    <HomeRow
      id="this-season"
      heading={`This season · ${label}`}
      seeAll={`/browse?year=${String(season.year)}&season=${season.season}`}
    >
      {season.items.map((media) => {
        const state = states.get(media.id);
        return (
          <MediaCard
            key={media.id}
            media={media}
            priority={false}
            actions={
              state && (
                <CardActions
                  mediaId={media.id}
                  title={displayTitle(media)}
                  state={state}
                />
              )
            }
          />
        );
      })}
    </HomeRow>
  );
}

async function RecentlyUpdated() {
  const user = await requireUser();
  const rows = await recentEntries(user.id, config.home.rowSize);
  if (rows.length === 0) return null;
  return (
    <HomeRow
      id="recently-updated"
      heading="Recently updated"
      seeAll="/list?status=all"
    >
      <EntryCards rows={rows} eager={false} />
    </HomeRow>
  );
}
