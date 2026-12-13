import { cacheLife, cacheTag } from "next/cache";
import { config } from "@/config";
import { currentSeason } from "@/server/catalog/season";
import { todayIn } from "@/server/list/rules";
import { entryRows } from "@/server/list/service";
import * as repo from "./repo";
import type { KindStats } from "./repo";

export type { KindStats };

export const profileTag = (userId: string) => `profile:${userId}`;

export interface ProfileStats {
  anime: KindStats;
  manga: KindStats;
}

/**
 * Both kinds' stats, cached per user (docs/plan/04 §4.4). The key is the user id, so entries are never
 * shared between users; callers check visibility first. List actions call `updateTag(profileTag(id))`;
 * the worker (MAL import/sync) can't reach Next's cache, so those changes show within `minutes`.
 */
export async function getProfileStats(userId: string): Promise<ProfileStats> {
  "use cache";
  cacheTag(profileTag(userId));
  cacheLife("minutes");
  const p = config.profile;
  const [anime, manga] = await Promise.all(
    (["anime", "manga"] as const).map((kind) =>
      repo.kindStats(
        userId,
        kind,
        p.defaultEpisodeMinutes,
        p.topGenres,
        config.list.scoreMax,
      ),
    ),
  );
  if (!anime || !manga) throw new Error("stats missing");
  return { anime, manga };
}

/** Whole years between `birthdate` and `today` (both `YYYY-MM-DD`). */
export function ageOn(birthdate: string, today: string) {
  const [by = 0, bm = 0, bd = 0] = birthdate.split("-").map(Number);
  const [ty = 0, tm = 0, td = 0] = today.split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

export interface ProfileHeader {
  userId: string;
  username: string;
  name: string;
  image: string | null;
  joinedAt: Date;
  age: number | null;
  malUsername: string | null;
  profilePublic: boolean;
}

export type ProfileView =
  { found: false } | { found: true; owner: boolean; header: ProfileHeader };

/**
 * The profile header for `username`, as `viewerId` may see it. Private profiles and disabled accounts
 * are "not found" to everyone but the owner (plan 04: stats are hidden when private).
 */
export async function getProfile(
  username: string,
  viewerId: string | undefined,
): Promise<ProfileView> {
  const u = await repo.findProfileUser(username);
  if (!u || u.disabledAt) return { found: false };
  const owner = viewerId === u.id;
  if (!u.profilePublic && !owner) return { found: false };
  return {
    found: true,
    owner,
    header: {
      userId: u.id,
      username: u.username,
      name: u.name,
      image: u.image,
      joinedAt: u.createdAt,
      age:
        u.showAge && u.birthdate
          ? ageOn(u.birthdate, todayIn(new Date()))
          : null,
      malUsername: await repo.findMalUsername(u.id),
      profilePublic: u.profilePublic,
    },
  };
}

/** "This Season" (04 §4.4): this season's anime being watched and completed, and manga being read. */
export async function getProfileShelves(userId: string) {
  const { year, season } = currentSeason(new Date());
  const size = config.profile.shelfSize;
  const [watching, completed, reading] = await Promise.all([
    entryRows(
      userId,
      { kind: "anime", status: "current", season: { season, year } },
      size,
    ),
    entryRows(
      userId,
      { kind: "anime", status: "completed", season: { season, year } },
      size,
    ),
    entryRows(
      userId,
      { kind: "manga", status: "current" },
      config.profile.currentlyReadingRow,
    ),
  ]);
  return { season, year, watching, completed, reading };
}

export type { Privacy } from "./repo";
export const getPrivacy = repo.findPrivacy;

const MIN_BIRTH_YEAR = 1900;

export type PrivacyResult =
  { ok: true } | { ok: false; error: "bad_birthdate" };

/** A birthdate is a real calendar day between 1900 and today (Asia/Jakarta). `null` clears it. */
export function validBirthdate(value: string | null, today: string) {
  if (value === null) return true;
  const d = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(d.getTime()) &&
    d.toISOString().startsWith(value) &&
    d.getUTCFullYear() >= MIN_BIRTH_YEAR &&
    value <= today
  );
}

/** Settings > Privacy (04 §4.4): public/private, show age, birthdate. Only the fields given change. */
export async function updatePrivacy(
  userId: string,
  patch: Partial<repo.Privacy>,
): Promise<PrivacyResult> {
  if (
    patch.birthdate !== undefined &&
    !validBirthdate(patch.birthdate, todayIn(new Date()))
  )
    return { ok: false, error: "bad_birthdate" };
  await repo.savePrivacy(userId, patch);
  return { ok: true };
}
