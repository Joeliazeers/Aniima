import { config } from "@/config";
import type { StreamingLink } from "@/server/db/schema";

/** One logo tile of "Watch on": a stored AniList link, or a channel search (no icon, a monogram). */
export interface WatchOption {
  key: string;
  label: string;
  url: string;
  icon: string | null;
  color: string | null;
  mono: string;
}

const offered = (
  regions: readonly string[] | undefined,
  region: string | null,
) => !regions || (region !== null && regions.includes(region));

/**
 * What a viewer in `region` is offered for a title (docs/plan/06, "Watch on"): the whitelisted sites its
 * links name, in the configured order and only where the service operates; then the YouTube channels of the
 * region, when AniList lists an official YouTube link for the title (the sign it is on YouTube at all).
 * Pure: the whitelist is applied at display, so changing it needs no refetch.
 */
export function watchOptions(
  links: StreamingLink[] | null,
  title: string,
  region: string | null,
): WatchOption[] {
  const all = links ?? [];
  const sites = config.streaming.sites.flatMap(({ names, regions }) => {
    const link = all.find((l) => names.includes(l.site));
    return link && offered(regions, region)
      ? [
          {
            key: names[0] ?? link.site,
            label: link.site,
            url: link.url,
            icon: link.icon,
            color: link.color,
            mono: link.site.slice(0, 1),
          },
        ]
      : [];
  });
  const onYoutube = all.some((l) => l.site === "YouTube");
  const channels = onYoutube
    ? config.streaming.channels.flatMap((c) =>
        offered(c.regions, region)
          ? [
              {
                key: c.key,
                label: `Search ${c.label}`,
                url: `https://www.youtube.com/@${c.handle}/search?query=${encodeURIComponent(title)}`,
                icon: null,
                color: c.color,
                mono: c.mono,
              },
            ]
          : [],
      )
    : [];
  return [...sites, ...channels];
}

/** A guess for viewers who never chose: the first language tag with a region ("id-ID" -> "ID"). */
export function regionFromAcceptLanguage(header: string | null): string | null {
  for (const part of (header ?? "").split(",")) {
    const tag = part.split(";")[0]?.trim() ?? "";
    const region = /^[a-z]{2,3}-([A-Za-z]{2})$/.exec(tag)?.[1]?.toUpperCase();
    if (region) return region;
  }
  return null;
}
