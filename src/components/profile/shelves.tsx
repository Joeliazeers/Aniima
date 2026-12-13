import Link from "next/link";
import { CardActions } from "@/components/list/card-actions";
import { EntryRibbon } from "@/components/list/entry-ribbon";
import { SEASON_LABEL } from "@/components/media/labels";
import { MEDIA_ROW as ROW, MediaCard } from "@/components/media/media-card";
import type { EntryRow } from "@/server/list/service";
import type { getProfileShelves } from "@/server/profile/service";
import { displayTitle } from "@/lib/display-title";

type Shelves = Awaited<ReturnType<typeof getProfileShelves>>;

function Shelf({
  heading,
  rows,
  owner,
  empty,
}: {
  heading: string;
  rows: EntryRow[];
  owner: boolean;
  empty: string;
}) {
  return (
    <div>
      <h3 className="text-ink-muted mb-2 text-sm font-medium">{heading}</h3>
      {rows.length === 0 ? (
        <p className="text-ink-subtle text-sm">{empty}</p>
      ) : (
        <ul className={ROW}>
          {rows.map((row) => (
            <MediaCard
              key={row.card.id}
              media={row.card}
              priority={false}
              href={row.card.visibility === "private" ? null : undefined}
              actions={
                owner ? (
                  <CardActions
                    mediaId={row.card.id}
                    title={displayTitle(row.card)}
                    state={{ media: row.media, entry: row.entry }}
                  />
                ) : (
                  <div className="pointer-events-none absolute inset-x-0 top-0 aspect-[2/3]">
                    <EntryRibbon entry={row.entry} media={row.media} />
                  </div>
                )
              }
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/** "This Season" (docs/plan/04 §4.4): watching and completed this-season anime, then manga being read. */
export function ProfileShelves({
  shelves,
  owner,
}: {
  shelves: Shelves;
  owner: boolean;
}) {
  const label = `${SEASON_LABEL[shelves.season] ?? shelves.season} ${String(shelves.year)}`;
  const none = shelves.watching.length === 0 && shelves.completed.length === 0;
  return (
    <section aria-labelledby="this-season" className="grid gap-6 [&>*]:min-w-0">
      <h2 id="this-season" className="text-lg font-semibold">
        This season · {label}
      </h2>
      {none ? (
        <p className="text-ink-muted text-sm">
          Nothing from {label} yet.{" "}
          <Link
            href={`/browse?year=${String(shelves.year)}&season=${shelves.season}`}
            className="text-link font-medium underline-offset-4 hover:underline"
          >
            Browse {label}
          </Link>
        </p>
      ) : (
        <>
          <Shelf
            heading="Currently watching"
            rows={shelves.watching}
            owner={owner}
            empty="Nothing being watched from this season."
          />
          <Shelf
            heading="Completed"
            rows={shelves.completed}
            owner={owner}
            empty="Nothing completed from this season yet."
          />
        </>
      )}
      <Shelf
        heading="Currently reading"
        rows={shelves.reading}
        owner={owner}
        empty="Nothing being read right now."
      />
    </section>
  );
}
