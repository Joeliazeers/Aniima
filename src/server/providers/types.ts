import type {
  genreGroup,
  media,
  mediaKind,
  orgRole,
  personRole,
  provider,
  relationType,
} from "@/server/db/schema";

// Normalization contract, docs/plan/03-data-ingestion.md. Nothing outside providers/ knows payload shapes.

type EnumValue<E extends { enumValues: readonly string[] }> =
  E["enumValues"][number];

export type Provider = EnumValue<typeof provider>;
export type MediaKind = EnumValue<typeof mediaKind>;

export interface ExternalId {
  provider: Provider;
  kind: MediaKind;
  id: number;
}

/** `media` columns a provider can supply; derived ones (slug, genre_ids, scores, ownership) are the service's job. */
export type MediaFields = Omit<
  typeof media.$inferInsert,
  | "id"
  | "kind"
  | "slug"
  | "genreIds"
  | "scoreBayes"
  | "visibility"
  | "ownerId"
  | "createdAt"
  | "updatedAt"
>;

export interface NormalizedMedia {
  provider: Provider;
  kind: MediaKind;
  /** The record's own ID (provider === this.provider; none for offline_db) plus every cross-ID it knows. */
  externalIds: ExternalId[];
  /** Only the fields this provider has: a missing key = not supplied, null = supplied and empty. */
  fields: Partial<MediaFields>;
  genres?: { name: string; group: EnumValue<typeof genreGroup> }[];
  tags?: { name: string; rank: number }[];
  orgs?: {
    name: string;
    role: EnumValue<typeof orgRole>;
    anilistId?: number;
  }[];
  people?: {
    name: string;
    role: EnumValue<typeof personRole>;
    anilistId?: number;
  }[];
  relations?: {
    target: ExternalId;
    relation: EnumValue<typeof relationType>;
  }[];
  /** Dates whose day was past the month's end, stored clamped (02); the importer notes them in import_run. */
  clampedDates?: { field: "startDate" | "endDate"; raw: string }[];
}

export interface ProviderAdapter<Raw> {
  provider: Provider;
  /** Zod: rejects malformed payloads. */
  parse(raw: unknown): Raw;
  /** Pure; unit-tested with fixtures. */
  normalize(raw: Raw): NormalizedMedia;
}
