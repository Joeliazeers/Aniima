import Image from "next/image";
import type { WatchOption } from "@/server/catalog/streaming";

/**
 * "Watch on": the official services offered where the viewer is (server/catalog/streaming.ts), as logo
 * tiles: the site's icon on its brand color. Each opens that title's page (or, for a YouTube channel, a
 * search of it) in a new tab. URLs are http(s) only and icons only from s4.anilist.co (checked at import).
 */
export function WatchOn({ options }: { options: WatchOption[] }) {
  return (
    <section aria-labelledby="watch-on-heading">
      <h2 id="watch-on-heading" className="text-ink-subtle text-xs">
        Watch on
      </h2>
      <ul className="mt-1.5 flex flex-wrap gap-2">
        {options.map((o) => (
          <li key={o.key}>
            <a
              href={o.url}
              target="_blank"
              rel="noopener noreferrer"
              title={o.label}
              className="bg-surface-3 grid size-11 place-items-center rounded-sm transition-transform duration-120 ease-out hover:scale-105 motion-reduce:transition-none"
              style={o.color ? { backgroundColor: o.color } : undefined}
            >
              {o.icon ? (
                <Image
                  src={o.icon}
                  alt=""
                  width={24}
                  height={24}
                  className="size-6 object-contain"
                />
              ) : (
                <span aria-hidden className="text-lg font-bold text-white">
                  {o.mono}
                </span>
              )}
              <span className="sr-only">
                {o.label.startsWith("Search ")
                  ? `${o.label} for this title`
                  : `Watch on ${o.label}`}{" "}
                (opens in a new tab)
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Holds the row's height while the viewer's region is read, so nothing below shifts (CLS). */
export function WatchOnSkeleton() {
  return (
    <div aria-hidden className="h-[4.25rem]">
      <div className="bg-surface-2 h-3 w-14 rounded-xs motion-safe:animate-pulse" />
      <div className="bg-surface-2 mt-2 size-11 rounded-sm motion-safe:animate-pulse" />
    </div>
  );
}
