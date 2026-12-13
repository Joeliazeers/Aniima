import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import type { MediaCard } from "@/server/catalog/repo";

/**
 * Landing hero (docs/plan/04 §4.5): the one display headline, two CTAs, this season's covers beside it.
 * `collage` streams in (it reads the catalog), the text is in the static shell.
 */
export function Hero({ collage }: { collage: ReactNode }) {
  return (
    <section className="relative isolate overflow-hidden">
      <div className="mx-auto grid max-w-screen-2xl gap-10 px-4 pt-10 pb-16 md:px-6 lg:grid-cols-[minmax(0,32rem)_1fr] lg:items-center lg:gap-16 lg:pt-20 lg:pb-24">
        {collage}
        <div className="lg:order-first">
          <h1 className="text-[40px] leading-[1.1] font-semibold tracking-[-1px] text-balance">
            Every episode. Every chapter. One list.
          </h1>
          <p className="text-ink-muted mt-5 max-w-[34rem] text-base leading-relaxed">
            A calm home for the anime you watch and the manga you read. Browse
            each season by its covers today; your list, MyAnimeList import and
            recommendations that explain themselves are on the way.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/register"
              className="bg-inverse-canvas text-inverse-ink inline-flex h-11 items-center rounded-md px-3.5 text-sm font-medium transition-opacity duration-120 ease-out hover:opacity-90 motion-reduce:transition-none"
            >
              Create account
            </Link>
            <Link
              href="/login"
              className="bg-surface-1 border-border-control hover:bg-surface-2 inline-flex h-11 items-center rounded-md border px-3.5 text-sm font-medium"
            >
              Log in
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Decorative (alt=""): the covers are the brand. A tilted wall of four columns that fades into the canvas
 * toward the headline and the page below; on phones a short band above the headline.
 */
export function CoverCollage({ covers }: { covers: MediaCard[] }) {
  const withArt = covers.filter((c) => c.coverUrl);
  const columns = COLUMNS.map((col) =>
    withArt.filter((_, i) => i % COLUMNS.length === col),
  );
  return (
    <CollageFrame>
      <div className="absolute inset-x-0 -top-6 grid rotate-[-6deg] grid-cols-4 gap-3 lg:-top-20 lg:left-6">
        {columns.map((column, col) => (
          <div
            key={col}
            // Odd columns drop half a cover, so the wall reads as a shelf, not a table.
            className={
              col % 2 === 1 ? "grid gap-3 pt-12 lg:pt-20" : "grid gap-3"
            }
          >
            {column.map((media) => (
              <div
                key={media.id}
                className="bg-surface-2 relative aspect-[2/3] overflow-hidden rounded-sm"
                style={
                  media.coverColor
                    ? { backgroundColor: media.coverColor }
                    : undefined
                }
              >
                <Image
                  src={media.coverUrl ?? ""}
                  alt=""
                  fill
                  sizes="(min-width:1024px) 11vw, 24vw"
                  className="object-cover"
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </CollageFrame>
  );
}

const COLUMNS = [0, 1, 2, 3];

/** The collage's box: also the Suspense fallback, so the headline never moves when the covers arrive. */
export function CollageFrame({ children }: { children?: ReactNode }) {
  return (
    <div
      aria-hidden
      className="relative h-44 [mask-image:linear-gradient(to_bottom,black_50%,transparent)] sm:h-60 lg:h-[30rem] lg:[mask-composite:intersect] lg:[mask-image:linear-gradient(to_right,transparent,black_30%),linear-gradient(to_bottom,transparent,black_12%,black_60%,transparent)]"
    >
      {children}
    </div>
  );
}
