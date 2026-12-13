import { config } from "@/config";
import { logger } from "@/lib/logger";
import type { FailedRecord } from "@/server/db/schema";
import { fetchAnilistPage } from "@/server/providers/anilist/client";
import { isBadIdError, type ProviderBatch } from "@/server/providers/fetch";
import type { ExternalId } from "@/server/providers/types";

// Fetch failures per ID (docs/plan/03, "Rate limiting"): a bad ID fails alone, an outage fails the job.

/** An ID to fetch. An AniList seed ID has no kind: the sweep asks for both. */
export type FetchKey = Omit<ExternalId, "kind"> &
  Partial<Pick<ExternalId, "kind">>;

/**
 * One per job. A bad ID (isBadIdError) is held, not recorded yet: `outageStreak` of them in a row with
 * one status are an outage after all, and then none may be marked fetched. A success, or a failure with
 * another status, confirms the held ones as bad IDs. Any other error is rethrown: an outage.
 */
export function badIdGuard() {
  let held: FailedRecord[] = [];
  let heldStatus: number | undefined;
  const release = (): FailedRecord[] => {
    const confirmed = held;
    held = [];
    heldStatus = undefined;
    return confirmed;
  };
  return {
    /** Unconfirmed bad IDs, oldest first. */
    get held(): readonly FailedRecord[] {
      return held;
    },
    /** After a success, or at the end of the job: the held IDs are bad IDs. */
    release,
    /** A failed fetch. Returns the bad IDs this confirms; throws on an outage. */
    hold(key: FetchKey, err: unknown): FailedRecord[] {
      if (!isBadIdError(err)) throw err;
      const confirmed = err.status === heldStatus ? [] : release();
      held.push({
        provider: key.provider,
        ...(key.kind && { kind: key.kind }),
        externalId: key.id,
        error: err.message,
      });
      heldStatus = err.status;
      logger.warn({ ...key, status: err.status }, "provider refused an ID");
      if (held.length >= config.catalog.outageStreak)
        throw new Error(
          `${String(held.length)} IDs in a row answered HTTP ${String(err.status)}: treating it as an outage`,
          { cause: err },
        );
      return confirmed;
    },
  };
}

type BadIdGuard = ReturnType<typeof badIdGuard>;

/**
 * One AniList id_in page. If the page fails, its IDs are asked one at a time (03), so a bad ID fails
 * alone. `fetched`: the keys AniList answered (found or not); `bad`: the bad IDs confirmed so far.
 */
export async function fetchAnilistIds<K extends FetchKey>(
  keys: K[],
  guard: BadIdGuard,
  signal: AbortSignal,
): Promise<{ batch: ProviderBatch; fetched: K[]; bad: FailedRecord[] }> {
  try {
    const batch = await fetchAnilistPage({ ids: keys.map((k) => k.id) });
    return { batch, fetched: keys, bad: guard.release() };
  } catch (err) {
    logger.warn(
      { provider: "anilist", from: keys[0]?.id, to: keys.at(-1)?.id, err },
      "AniList page failed: asking for its IDs one by one",
    );
  }
  const batch: ProviderBatch = { records: [], failed: 0 };
  const fetched: K[] = [];
  const bad: FailedRecord[] = [];
  for (const key of keys) {
    signal.throwIfAborted();
    try {
      const one = await fetchAnilistPage({ ids: [key.id] });
      batch.records.push(...one.records);
      batch.failed += one.failed;
      fetched.push(key);
      bad.push(...guard.release());
    } catch (err) {
      bad.push(...guard.hold(key, err));
    }
  }
  return { batch, fetched, bad };
}
