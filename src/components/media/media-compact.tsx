import Image from "next/image";
import { FORMAT_LABEL } from "./labels";
import { StarIcon } from "@/components/ui/icons";
import type { MediaCard } from "@/server/catalog/repo";
import { displayTitle } from "@/lib/display-title";

/** Compact variant (docs/plan/06, DESIGN.md media-card): a 40px cover, one-line title, meta. The caller supplies the link. */
export function MediaCompact({ media }: { media: MediaCard }) {
  const meta = [media.format && FORMAT_LABEL[media.format], media.startYear]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      <span
        className="bg-surface-2 relative block aspect-[2/3] w-10 shrink-0 overflow-hidden rounded-sm"
        style={
          media.coverColor ? { backgroundColor: media.coverColor } : undefined
        }
      >
        {media.coverUrl && (
          <Image
            src={media.coverUrl}
            alt=""
            fill
            sizes="40px"
            className="object-cover"
          />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">
          {displayTitle(media)}
        </span>
        <span className="text-ink-muted flex items-center gap-2 text-xs">
          {meta && <span>{meta}</span>}
          {media.scoreDisplay !== null && (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <StarIcon className="size-3" />
              <span className="sr-only">Score </span>
              {media.scoreDisplay.toFixed(2)}
            </span>
          )}
        </span>
      </span>
    </>
  );
}
