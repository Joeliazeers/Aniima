import { z } from "zod";
import { config } from "@/config";
import { FORMATS, SEASONS, STATUSES } from "@/server/catalog/browse-query";
import { synopsisFromEditing } from "@/server/providers/sanitize";

// Admin → Media form (DESIGN.md "Admin"): the trust boundary for create and edit. Pure: the action parses
// FormData with it and maps the issues to fields.

const A = config.admin;
const blank = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? undefined : v;
const text = (max: number) =>
  z.preprocess(blank, z.string().trim().max(max).optional());
const count = (max: number) =>
  z.preprocess(blank, z.coerce.number().int().min(1).max(max).optional());
const year = z.preprocess(
  blank,
  z.coerce
    .number()
    .int()
    .min(config.browse.minYear)
    .max(config.browse.maxYear)
    .optional(),
);
const day = z.preprocess(blank, z.iso.date().optional());

/** What next/image will load (next.config's remotePatterns): https, a listed host, under its path. */
export function allowedImageUrl(url: string) {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  return (
    u.protocol === "https:" &&
    config.images.remotePatterns.some(
      (p) =>
        p.hostname === u.hostname &&
        (!("pathname" in p) ||
          u.pathname.startsWith(p.pathname.replace(/\*\*$/, ""))),
    )
  );
}
const imageUrl = z.preprocess(
  blank,
  z
    .string()
    .refine(allowedImageUrl, "Use an https cover URL from a known CDN.")
    .optional(),
);

export const mediaInput = z
  .object({
    kind: z.enum(["anime", "manga"]),
    titleRomaji: z.string().trim().min(1).max(A.titleMaxLength),
    titleEnglish: text(A.titleMaxLength),
    titleNative: text(A.titleMaxLength),
    synonyms: z.preprocess(
      (v) =>
        typeof v === "string"
          ? v
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean)
          : v,
      z.array(z.string().max(A.titleMaxLength)).max(A.synonymsMax),
    ),
    format: z.preprocess(
      blank,
      z.enum([...FORMATS.anime, ...FORMATS.manga]).optional(),
    ),
    status: z.preprocess(blank, z.enum(STATUSES).optional()),
    season: z.preprocess(blank, z.enum(SEASONS).optional()),
    seasonYear: year,
    startDate: day,
    endDate: day,
    startYear: year,
    episodes: count(A.episodesMax),
    durationMin: count(A.durationMaxMin),
    chapters: count(A.chaptersMax),
    volumes: count(A.volumesMax),
    genreIds: z.array(z.coerce.number().int().positive()).max(100),
    synopsis: text(A.synopsisMaxLength),
    coverUrl: imageUrl,
    bannerUrl: imageUrl,
    isNsfw: z.preprocess((v) => v === "on" || v === true, z.boolean()),
  })
  .superRefine((m, ctx) => {
    if (m.format && !FORMATS[m.kind].includes(m.format))
      ctx.addIssue({
        code: "custom",
        path: ["format"],
        message: `Not a ${m.kind} format.`,
      });
    if (
      m.kind === "anime" &&
      (m.season === undefined) !== (m.seasonYear === undefined)
    )
      ctx.addIssue({
        code: "custom",
        path: ["seasonYear"],
        message: "Give both the season and its year, or neither.",
      });
    if (m.startDate && m.endDate && m.endDate < m.startDate)
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "Ends before it starts.",
      });
  })
  .transform((m) => {
    const anime = m.kind === "anime";
    return {
      kind: m.kind,
      titleRomaji: m.titleRomaji,
      titleEnglish: m.titleEnglish ?? null,
      titleNative: m.titleNative ?? null,
      synonyms: m.synonyms,
      format: m.format ?? null,
      status: m.status ?? null,
      // The other kind's fields are dropped (the media CHECK: only anime has episodes and a season).
      season: anime ? (m.season ?? null) : null,
      seasonYear: anime ? (m.seasonYear ?? null) : null,
      startDate: m.startDate ?? null,
      endDate: m.endDate ?? null,
      // A full date decides the year (02: start_year is filled whenever a real year is known).
      startYear: m.startDate
        ? Number(m.startDate.slice(0, 4))
        : (m.startYear ?? null),
      endYear: m.endDate ? Number(m.endDate.slice(0, 4)) : null,
      episodes: anime ? (m.episodes ?? null) : null,
      durationMin: anime ? (m.durationMin ?? null) : null,
      chapters: anime ? null : (m.chapters ?? null),
      volumes: anime ? null : (m.volumes ?? null),
      genreIds: [...new Set(m.genreIds)].sort((a, b) => a - b),
      // Same rule as imported text: only <br>, <i> and <b> survive (03, "Synopsis sanitizing").
      synopsis: synopsisFromEditing(m.synopsis),
      coverUrl: m.coverUrl ?? null,
      bannerUrl: m.bannerUrl ?? null,
      isNsfw: m.isNsfw,
    };
  });

export type MediaInput = z.output<typeof mediaInput>;
export type MediaField = keyof z.input<typeof mediaInput>;

/** FormData → the schema's input: repeated genreIds, everything else as one string. */
export function mediaFormValues(form: FormData) {
  return {
    ...Object.fromEntries(
      [...form.entries()].filter(([, v]) => typeof v === "string"),
    ),
    genreIds: form.getAll("genreIds"),
  };
}
