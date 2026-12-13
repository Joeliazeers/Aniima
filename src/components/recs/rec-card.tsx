import { CardActions } from "@/components/list/card-actions";
import { MediaCard } from "@/components/media/media-card";
import type { ListState } from "@/server/list/service";
import type { RecCard as Card, RecKind } from "@/server/recs/service";
import { NotInterestedItem, NotInterestedSlot } from "./not-interested";
import { ReasonText, reasonString } from "./reason-text";
import { displayTitle } from "@/lib/display-title";

const SIZES = "(min-width:1024px) 18vw, 150px";
/** The first row loads eagerly. */
const EAGER = 5;

/** DESIGN.md `media-card` rec: the grid card with its reason line and up to two genre tags. */
export function RecCard({
  item,
  kind,
  index,
  state,
  hideable,
}: {
  item: Card;
  kind: RecKind;
  index: number;
  state: ListState | undefined;
  /** New sections only: "Not interested" is excluded from New picks, not Rewatch (05). */
  hideable?: true;
}) {
  const [reason] = item.reasons;
  const card = (
    <MediaCard
      media={item}
      priority={index < EAGER}
      sizes={SIZES}
      details={
        <>
          {reason && (
            <p
              title={reasonString(reason, kind)}
              className="text-ink-muted mt-1 line-clamp-2 text-xs"
            >
              <ReasonText reason={reason} kind={kind} />
            </p>
          )}
          {item.genres.length > 0 && (
            <p className="mt-1.5 flex h-5 flex-wrap gap-1 overflow-hidden">
              {item.genres.map((g) => (
                <span
                  key={g}
                  className="bg-surface-2 text-ink-muted rounded-sm px-1.5 text-xs leading-5"
                >
                  {g}
                </span>
              ))}
            </p>
          )}
        </>
      }
      actions={
        state && (
          <CardActions
            mediaId={item.id}
            title={displayTitle(item)}
            state={state}
            unlistedItems={hideable && <NotInterestedItem />}
          />
        )
      }
    />
  );
  return hideable ? (
    <NotInterestedSlot mediaId={item.id} title={displayTitle(item)}>
      {card}
    </NotInterestedSlot>
  ) : (
    card
  );
}
