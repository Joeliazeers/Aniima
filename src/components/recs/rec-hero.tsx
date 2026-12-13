import Image from "next/image";
import Link from "next/link";
import { FORMAT_LABEL } from "@/components/media/labels";
import { cx } from "@/components/ui/cx";
import { StarIcon } from "@/components/ui/icons";
import { mediaPath } from "@/server/catalog/media-path";
import type { ListState } from "@/server/list/service";
import type { RecCard, RecKind } from "@/server/recs/service";
import { HeroActions } from "./hero-actions";
import { ReasonText } from "./reason-text";
import { displayTitle } from "@/lib/display-title";

const KIND_LABEL: Record<RecKind, string> = { anime: "Anime", manga: "Manga" };

/** DESIGN.md `rec-hero`: pick #1 of the chosen kind's New section, with room to explain itself. */
export function RecHero({
  item,
  kind,
  state,
}: {
  item: RecCard;
  kind: RecKind;
  state: ListState | undefined;
}) {
  const href = mediaPath(item);
  const meta = [item.format && FORMAT_LABEL[item.format], item.startYear]
    .filter(Boolean)
    .join(" · ");
  return (
    <section
      aria-labelledby="rec-hero-title"
      className="bg-surface-1 mt-6 overflow-hidden rounded-lg"
    >
      {item.bannerUrl && (
        <div className="relative h-24 md:h-40">
          <Image
            src={item.bannerUrl}
            alt=""
            fill
            priority
            sizes="(min-width:1536px) 1488px, 100vw"
            className="object-cover"
          />
        </div>
      )}
      <div className="grid grid-cols-[112px_1fr] gap-x-4 gap-y-4 p-6 md:grid-cols-[176px_1fr] md:gap-x-6">
        <Link
          href={href}
          tabIndex={-1}
          aria-hidden
          className={cx(
            "relative aspect-[2/3] self-start overflow-hidden rounded-sm md:row-span-2",
            item.bannerUrl && "md:-mt-[132px]",
          )}
          style={
            item.coverColor ? { backgroundColor: item.coverColor } : undefined
          }
        >
          {item.coverUrl && (
            <Image
              src={item.coverUrl}
              alt=""
              fill
              priority={!item.bannerUrl}
              sizes="(min-width:768px) 176px, 112px"
              className="object-cover"
            />
          )}
        </Link>
        <div className="min-w-0">
          <p className="text-ink-subtle text-xs">
            Top pick · {KIND_LABEL[kind]}
          </p>
          <h2
            id="rec-hero-title"
            className="mt-1 text-xl leading-tight font-semibold tracking-tight md:text-2xl"
          >
            <Link
              href={href}
              className="focus-visible:outline-focus-ring rounded-xs hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {displayTitle(item)}
            </Link>
          </h2>
          <p className="text-ink-muted mt-1 flex flex-wrap items-center gap-x-1.5 text-sm tabular-nums">
            {meta}
            {item.scoreDisplay !== null && (
              <>
                {meta && <span aria-hidden>·</span>}
                <StarIcon className="size-3.5" />
                <span className="sr-only">Score </span>
                {item.scoreDisplay.toFixed(2)}
              </>
            )}
          </p>
          {item.genres.length > 0 && (
            <p className="mt-2 flex flex-wrap gap-1">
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
        </div>
        <div className="col-span-2 grid content-start gap-4 md:col-span-1 md:col-start-2">
          <ul className="text-ink-muted grid gap-1 text-sm">
            {item.reasons.map((r, i) => (
              <li key={i}>
                <ReasonText reason={r} kind={kind} />
              </li>
            ))}
          </ul>
          {item.synopsis && (
            <p
              className="text-ink-muted line-clamp-3 max-w-prose text-sm max-md:hidden"
              // Sanitized at import (docs/plan/07, security).
              dangerouslySetInnerHTML={{ __html: item.synopsis }}
            />
          )}
          {state && (
            <HeroActions
              mediaId={item.id}
              title={displayTitle(item)}
              href={href}
              state={state}
            />
          )}
        </div>
      </div>
    </section>
  );
}
