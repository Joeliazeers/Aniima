import Image from "next/image";
import type { ReactNode } from "react";
import Link from "next/link";
import { StarIcon } from "@/components/ui/icons";
import { mediaPath } from "@/server/catalog/media-path";
import type { MediaCard as Card } from "@/server/catalog/repo";
import { FORMAT_LABEL } from "./labels";
import { displayTitle } from "@/lib/display-title";

/** The cover grid every page of cards uses (browse, the list's grid view). */
export const MEDIA_GRID =
  "grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6";

/** A row of cards: phones scroll it sideways (snap), from 640px it is a grid (docs/plan/06 MediaRow). */
export const MEDIA_ROW =
  "grid auto-cols-[8.5rem] grid-flow-col gap-3 overflow-x-auto pb-2 snap-x snap-mandatory sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-4 sm:overflow-visible lg:grid-cols-6 [&>li]:snap-start";

const COVER_SIZES =
  "(min-width:1536px) 14vw, (min-width:1024px) 18vw, (min-width:640px) 30vw, 46vw";

/**
 * Grid variant (docs/plan/06): cover with its color as placeholder, title clamped to 2 lines, format and
 * year. `actions` is the signed-in user's list overlay (CardActions); it sits beside the link, not in it.
 */
export function MediaCard({
  media,
  priority,
  actions,
  details,
  sizes = COVER_SIZES,
  href = mediaPath(media),
  userScore,
}: {
  media: Card;
  priority: boolean;
  actions?: ReactNode;
  /** Replaces the format · year line, outside the link (a rec card's reason and genre tags). */
  details?: ReactNode;
  sizes?: string;
  /** Where the card leads; null = nowhere (a custom title has no detail page). */
  href?: string | null;
  /** On /list: the user's own rating replaces the catalog score (null = unrated, so no badge). */
  userScore?: number | null;
}) {
  const mine = userScore !== undefined;
  const shown = mine ? userScore : media.scoreDisplay;
  const meta = [media.format && FORMAT_LABEL[media.format], media.startYear]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className="group/card relative">
      <CardLink href={href}>
        <div
          className="bg-surface-2 relative aspect-[2/3] overflow-hidden rounded-sm"
          style={
            media.coverColor ? { backgroundColor: media.coverColor } : undefined
          }
        >
          {media.coverUrl && (
            <Image
              src={media.coverUrl}
              alt=""
              fill
              sizes={sizes}
              loading={priority ? "eager" : undefined}
              className="object-cover transition-transform duration-200 ease-out group-hover:scale-[1.03] motion-reduce:transition-none"
            />
          )}
          {shown !== null && (
            // With list actions the ribbon takes the bottom edge, so the score moves to the top.
            <span
              className={`bg-scrim text-on-scrim absolute left-1.5 inline-flex items-center gap-1 rounded-xs ${actions ? "top-1.5" : "bottom-1.5"} px-1.5 py-0.5 text-xs font-medium tabular-nums`}
            >
              <span className="sr-only">{mine ? "Your score " : "Score "}</span>
              {mine && <StarIcon aria-hidden="true" className="size-3" />}
              {mine ? shown : shown.toFixed(2)}
            </span>
          )}
        </div>
        <h3 className="mt-2 line-clamp-2 text-sm font-medium">
          {displayTitle(media)}
        </h3>
        {!details && meta && <p className="text-ink-subtle text-xs">{meta}</p>}
      </CardLink>
      {details}
      {actions}
    </li>
  );
}

function CardLink({
  href,
  children,
}: {
  href: string | null;
  children: ReactNode;
}) {
  const className =
    "group focus-visible:outline-focus-ring block rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4";
  return href === null ? (
    <div className={className}>{children}</div>
  ) : (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}
