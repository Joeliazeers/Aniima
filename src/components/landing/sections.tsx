import Link from "next/link";
import { MediaCard } from "@/components/media/media-card";
import { SEASON_LABEL } from "@/components/media/labels";
import type { SeasonTrending } from "@/server/catalog/browse-service";

const SECTION = "mx-auto max-w-screen-2xl px-4 md:px-6";

/** "Trending this season": a sideways row of covers, the season named, a way into /browse. */
export function TrendingStrip({ trending }: { trending: SeasonTrending }) {
  const season = `${SEASON_LABEL[trending.season] ?? trending.season} ${String(trending.year)}`;
  const browseHref = `/browse?year=${String(trending.year)}&season=${trending.season}`;
  return (
    <section aria-labelledby="trending-heading" className={SECTION}>
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2
            id="trending-heading"
            className="text-lg font-semibold tracking-tight"
          >
            Trending this season
          </h2>
          <p className="text-ink-subtle mt-1 text-sm">{season}</p>
        </div>
        <Link
          href={browseHref}
          className="text-link inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline"
        >
          See all {season}
        </Link>
      </div>
      {trending.items.length === 0 ? (
        <p className="text-ink-subtle mt-6 text-sm">
          Nothing from {season} is in the catalog yet.{" "}
          <Link
            href="/browse"
            className="text-link underline underline-offset-4"
          >
            Browse everything
          </Link>
        </p>
      ) : (
        // Scrolls sideways on every width: a strip, not a grid (04 §4.5).
        <ul className="-mx-4 mt-5 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pb-4 md:-mx-6 md:scroll-px-6 md:px-6 [&>li]:w-36 [&>li]:shrink-0 [&>li]:snap-start md:[&>li]:w-44">
          {trending.items.map((media) => (
            <MediaCard key={media.id} media={media} priority={false} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** The strip's fallback while the catalog query streams in: same heading and card sizes, no shift. */
export function TrendingSkeleton() {
  return (
    <section aria-label="Trending this season" className={SECTION}>
      <h2 className="text-lg font-semibold tracking-tight">
        Trending this season
      </h2>
      <p className="bg-surface-2 mt-2 h-4 w-20 rounded-xs motion-safe:animate-pulse" />
      <ul
        aria-hidden
        className="-mx-4 mt-5 flex gap-4 overflow-hidden px-4 pb-4 md:-mx-6 md:px-6 [&>li]:w-36 [&>li]:shrink-0 md:[&>li]:w-44"
      >
        {Array.from({ length: SKELETON_CARDS }, (_, i) => (
          <li key={i}>
            <div className="bg-surface-2 aspect-[2/3] rounded-sm motion-safe:animate-pulse" />
            <div className="bg-surface-2 mt-2 h-4 w-4/5 rounded-xs motion-safe:animate-pulse" />
          </li>
        ))}
      </ul>
    </section>
  );
}

const SKELETON_CARDS = 8;

const FEATURES = [
  {
    title: "Track everything",
    body: "Watching, reading, completed, paused, dropped. One tap adds an episode or a chapter, and reaching the last one completes it, with Undo. Keep a count of every rewatch and reread.",
  },
  {
    title: "Bring your MAL list",
    body: "Import from your MyAnimeList account, a public username or an XML export, and sync back with a preview of every change first. Nothing is deleted on MAL, and your list exports as MAL XML any time.",
  },
  {
    title: "Recommendations that explain themselves",
    body: "New anime and manga, plus what to rewatch or reread, each with the reason it was picked. Ten at a time, and a new batch every six hours.",
  },
  {
    title: "Find where to watch",
    body: "Every anime page has its PVs to play in place, and links to the official sites that stream it in your region.",
  },
];

/** The promises (04 §4.5), set as text. */
export function FeatureList() {
  return (
    <section aria-label="What it does" className={`${SECTION} mt-24`}>
      <ul className="grid gap-10 md:grid-cols-2 md:gap-8 lg:grid-cols-4">
        {FEATURES.map((feature) => (
          <li key={feature.title} className="border-hairline border-t pt-6">
            <h3 className="text-lg font-semibold tracking-tight text-balance">
              {feature.title}
            </h3>
            <p className="text-ink-muted mt-3 max-w-[38ch] text-sm leading-relaxed">
              {feature.body}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** DESIGN.md cta-banner: the landing's closing call to action. */
export function ClosingCta() {
  return (
    <section className={`${SECTION} mt-24`}>
      <div className="bg-surface-1 flex flex-col items-start gap-6 rounded-lg p-8 md:flex-row md:items-center md:justify-between md:p-12">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">
            Start your list
          </h2>
          <p className="text-ink-muted mt-2 text-sm">
            A username and a password. No email, no ads.
          </p>
        </div>
        <Link
          href="/register"
          className="bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed inline-flex h-11 shrink-0 items-center rounded-md px-3.5 text-sm font-medium transition-colors duration-120 ease-out motion-reduce:transition-none"
        >
          Create account
        </Link>
      </div>
    </section>
  );
}
