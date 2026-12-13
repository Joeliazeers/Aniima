import Link from "next/link";
import { CardActions } from "@/components/list/card-actions";
import { MEDIA_GRID as GRID, MediaCard } from "@/components/media/media-card";
import { getCurrentUser } from "@/server/auth/guards";
import { browse } from "@/server/catalog/browse-service";
import {
  browseQueryString,
  type BrowseFilter,
} from "@/server/catalog/browse-query";
import { listStatesFor } from "@/server/list/service";
import { displayTitle } from "@/lib/display-title";

/** Cards above the fold load eagerly; the rest lazily (one row on a wide screen). */
const EAGER_CARDS = 6;

const browseHref = (filter: BrowseFilter, after?: string) => {
  const query = browseQueryString(filter, after);
  return query ? `/browse?${query}` : "/browse";
};

export function GridSkeleton() {
  return (
    <ul aria-hidden className={GRID}>
      {Array.from({ length: 12 }, (_, i) => (
        <li key={i}>
          <div className="bg-surface-2 aspect-[2/3] rounded-sm motion-safe:animate-pulse" />
          <div className="bg-surface-2 mt-2 h-4 w-4/5 rounded-xs motion-safe:animate-pulse" />
        </li>
      ))}
    </ul>
  );
}

export async function BrowseResults({
  filter,
  after,
}: {
  filter: BrowseFilter;
  after: string | undefined;
}) {
  const [{ items, nextCursor, fuzzy }, user] = await Promise.all([
    browse(filter, after, { includeNsfw: false }),
    getCurrentUser(),
  ]);
  // The grid is shared-cached; the user's list state is read per request, for these cards only.
  const states = await listStatesFor(
    user?.id,
    items.map((m) => m.id),
  );
  if (items.length === 0)
    return (
      <div role="status" className="py-16 text-center">
        <p className="text-lg font-semibold">Nothing matches</p>
        <p className="text-ink-subtle mt-1 text-sm">
          Try fewer filters{filter.q ? " or a different spelling" : ""}.
        </p>
        <Link
          href={browseHref({ ...EMPTY, kind: filter.kind })}
          className="bg-surface-1 border-border-control mt-4 inline-flex min-h-11 items-center rounded-md border px-4 text-sm font-medium"
        >
          Clear all filters
        </Link>
        {filter.q && (
          <p className="text-ink-muted mt-4 text-sm">
            Not in the catalog yet?{" "}
            <Link
              href={`/list/custom?${new URLSearchParams({ title: filter.q, kind: filter.kind }).toString()}`}
              className="text-link font-medium underline-offset-4 hover:underline"
            >
              Add it as a custom title
            </Link>
          </p>
        )}
      </div>
    );
  return (
    <section aria-labelledby="results-heading">
      <h2 id="results-heading" className="sr-only">
        Results
      </h2>
      {fuzzy && (
        <p role="status" className="text-ink-muted mb-4 text-sm">
          No exact match for “{filter.q}”. Showing close matches.
        </p>
      )}
      <ul className={GRID}>
        {items.map((media, i) => {
          const state = states.get(media.id);
          return (
            <MediaCard
              key={media.id}
              media={media}
              priority={i < EAGER_CARDS && !after}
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
      </ul>
      {(nextCursor || after) && (
        <nav aria-label="Pagination" className="mt-8 flex gap-3">
          {after && (
            <Link href={browseHref(filter)} className={PAGE_LINK}>
              First page
            </Link>
          )}
          {nextCursor && (
            <Link
              href={browseHref(filter, nextCursor)}
              rel="next"
              className={PAGE_LINK}
            >
              Next page
            </Link>
          )}
        </nav>
      )}
    </section>
  );
}

const PAGE_LINK =
  "bg-surface-1 border-border-control inline-flex min-h-11 items-center rounded-md border px-4 text-sm font-medium hover:bg-surface-2";
const EMPTY: BrowseFilter = {
  kind: "anime",
  q: "",
  format: [],
  genre: [],
  status: [],
  sort: "popularity",
};
