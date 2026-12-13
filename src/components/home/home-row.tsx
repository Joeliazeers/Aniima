import Link from "next/link";
import type { ReactNode } from "react";
import { CardActions } from "@/components/list/card-actions";
import { MEDIA_ROW, MediaCard } from "@/components/media/media-card";
import type { EntryRow } from "@/server/list/service";
import { displayTitle } from "@/lib/display-title";

/** Rows' covers that load eagerly: the first screen on a phone. */
const EAGER_CARDS = 3;

// Phones scroll the whole row; from 640px it is one line of the grid (4, then 6), "See all" has the rest.
const ONE_LINE = `${MEDIA_ROW} sm:max-lg:[&>li:nth-child(n+5)]:hidden lg:[&>li:nth-child(n+7)]:hidden`;

/** One /home section (DESIGN.md "Home"): a heading, "See all" on the right, a row of cards. */
export function HomeRow({
  id,
  heading,
  seeAll,
  children,
}: {
  id: string;
  heading: string;
  seeAll: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="min-w-0">
      <div className="mb-3 flex items-center justify-between gap-4">
        <h2 id={id} className="text-lg font-semibold tracking-tight">
          {heading}
        </h2>
        <Link
          href={seeAll}
          className="text-link -mr-2 inline-flex min-h-11 shrink-0 items-center px-2 text-sm font-medium underline-offset-4 hover:underline"
        >
          See all<span className="sr-only"> {heading}</span>
        </Link>
      </div>
      <ul className={ONE_LINE}>{children}</ul>
    </section>
  );
}

/** The user's own entries as cards with their quick actions ("+1" on Watching / Reading). */
export function EntryCards({
  rows,
  eager,
}: {
  rows: EntryRow[];
  eager: boolean;
}) {
  return rows.map((row, i) => (
    <MediaCard
      key={row.card.id}
      media={row.card}
      priority={eager && i < EAGER_CARDS}
      href={row.card.visibility === "private" ? null : undefined}
      actions={
        <CardActions
          mediaId={row.card.id}
          title={displayTitle(row.card)}
          state={{ media: row.media, entry: row.entry }}
        />
      }
    />
  ));
}

/** A section's placeholder in its final layout: a heading bar and a row of covers. */
export function RowSkeleton() {
  return (
    <div aria-hidden>
      <div className="bg-surface-2 mb-3 h-7 w-44 rounded-xs motion-safe:animate-pulse" />
      <ul className={ONE_LINE}>
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i}>
            <div className="bg-surface-2 aspect-[2/3] rounded-sm motion-safe:animate-pulse" />
            <div className="bg-surface-2 mt-2 h-4 w-4/5 rounded-xs motion-safe:animate-pulse" />
          </li>
        ))}
      </ul>
    </div>
  );
}
