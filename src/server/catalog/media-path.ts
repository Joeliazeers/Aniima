import type { Kind } from "./browse-query";

// Client-safe URL contract of the detail pages: /anime/<id>/<slug>, /manga/<id>/<slug> (docs/plan/06).
// The id decides; the slug is cosmetic and always corrected by a redirect.

export const mediaPath = (media: {
  kind: Kind;
  id: number;
  slug: string | null;
}) => `/${media.kind}/${String(media.id)}${media.slug ? `/${media.slug}` : ""}`;

/** The canonical path when the requested slug segments differ from it, else null. */
export function slugRedirect(
  media: { kind: Kind; id: number; slug: string | null },
  segments: string[] | undefined,
): string | null {
  const wanted = media.slug ? [media.slug] : [];
  const got = segments ?? [];
  const same =
    got.length === wanted.length && got.every((s, i) => s === wanted[i]);
  return same ? null : mediaPath(media);
}

/** Digits only and a safe integer: `1e3`, `1.5` and `007x` are not ids. */
export function parseMediaId(raw: string): number | null {
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}
