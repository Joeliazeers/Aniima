import { MEDIA_GRID, MediaCard } from "@/components/media/media-card";
import type { ListPageRow, ListView } from "@/server/list/service";
import { CardActions } from "./card-actions";
import { ListRow } from "./list-row";
import { displayTitle } from "@/lib/display-title";
import { ListTextRow } from "./list-text-row";

/** One page of /list entries, as table rows or cover cards. The page and "Load more" both render it. */
export function ListEntries({
  rows,
  view,
  showStatus,
}: {
  rows: ListPageRow[];
  view: ListView;
  showStatus: boolean;
}) {
  if (view === "grid")
    return (
      <ul className={`${MEDIA_GRID} mt-5`}>
        {rows.map((row) => (
          <MediaCard
            key={row.card.id}
            media={row.card}
            priority={false}
            userScore={row.entry.score}
            href={row.card.visibility === "private" ? null : undefined}
            actions={
              <CardActions
                mediaId={row.card.id}
                title={displayTitle(row.card)}
                state={{ media: row.media, entry: row.entry }}
              />
            }
          />
        ))}
      </ul>
    );
  if (view === "list")
    return (
      <div role="list" className="mt-4">
        {rows.map((row) => (
          <ListTextRow key={row.card.id} row={row} showStatus={showStatus} />
        ))}
      </div>
    );
  return (
    <div role="rowgroup">
      {rows.map((row) => (
        <ListRow key={row.card.id} row={row} showStatus={showStatus} />
      ))}
    </div>
  );
}
