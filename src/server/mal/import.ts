import { gunzipSync } from "node:zlib";
import { z } from "zod";
import { config } from "@/config";
import { logger } from "@/lib/logger";
import { fetchMissingAnilist, fetchMissingMal } from "@/server/catalog/refresh";
import type { UserJobError } from "@/server/db/schema";
import { sendUserJob } from "@/server/jobs/queue";
import type { EntryFields, ListStatus } from "@/server/list/rules";
import {
  type AnilistListEntry,
  fetchAnilistUserList,
} from "@/server/providers/anilist/user-list";
import { ProviderHttpError } from "@/server/providers/fetch";
import {
  fetchMalUserList,
  MAL_STATUSES,
  parseMalXml,
  type ListOwner,
  type MalListEntry,
} from "@/server/providers/mal/user-list";
import type { MediaKind } from "@/server/providers/types";
import { MalReauthError, withMalToken } from "./link";
import { collapseByMedia, importDecision, type MergeMode } from "./merge";
import * as repo from "./repo";
import { anilistToLocal, malToLocal } from "./status-map";

// MAL and AniList -> local import (docs/plan/03, "Import"). Web starts it (startImport), the worker runs it
// (runImport). Both providers share the `mal_import` job kind: renaming it would cost an enum migration.

const KINDS: readonly MediaKind[] = ["anime", "manga"];
const SMALLINT_MAX = 32_767;
const GZIP_MAGIC = [0x1f, 0x8b] as const;
const NOT_FOUND = 404;
const FORBIDDEN = 403;

const entrySchema = z.object({
  kind: z.enum(["anime", "manga"]),
  malId: z.number().int().positive(),
  title: z.string().nullable(),
  status: z.enum(MAL_STATUSES),
  score: z.number().int().nullable(),
  progress: z.number().int().nonnegative(),
  progressVolumes: z.number().int().nonnegative(),
  isRepeating: z.boolean(),
  repeatCount: z.number().int().nonnegative(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  notes: z.string().nullable(),
  updatedAt: z.string().nullable(),
}) satisfies z.ZodType<MalListEntry>;

/** What a job keeps in user_job.params: where the list comes from (XML entries travel inside). */
const paramsSchema = z.discriminatedUnion("source", [
  z.object({ source: z.literal("linked") }),
  z.object({ source: z.literal("username"), username: z.string() }),
  z.object({ source: z.literal("anilist"), username: z.string() }),
  z.object({
    source: z.literal("xml"),
    entries: z.array(entrySchema),
    skipped: z.number().int(),
  }),
]);
type ImportParams = z.infer<typeof paramsSchema>;

export type ImportSource =
  | { source: "linked" }
  | { source: "username"; username: string }
  | { source: "anilist"; username: string }
  | { source: "xml"; file: Uint8Array };

export type StartResult =
  | { ok: true }
  | {
      ok: false;
      error:
        | "busy"
        | "not_linked"
        | "bad_file"
        | "bad_username"
        | "empty"
        | "too_large"
        | "unavailable";
    };

function readXml(
  file: Uint8Array,
): ImportParams | "bad_file" | "empty" | "too_large" {
  try {
    const zipped = file[0] === GZIP_MAGIC[0] && file[1] === GZIP_MAGIC[1];
    // maxOutputLength stops a zip bomb at the same limit as a plain upload.
    const xml = (
      zipped
        ? gunzipSync(file, { maxOutputLength: config.mal.xmlMaxBytes })
        : Buffer.from(file)
    ).toString("utf8");
    const { entries, skipped } = parseMalXml(xml);
    if (entries.length > config.mal.importMaxEntries) return "too_large";
    return entries.length ? { source: "xml", entries, skipped } : "empty";
  } catch (err) {
    if (err instanceof RangeError) return "too_large";
    return "bad_file";
  }
}

/** Web: validates the source, records a queued user_job and hands it to the worker. */
export async function startImport(
  userId: string,
  input: ImportSource,
): Promise<StartResult> {
  let params: ImportParams;
  if (input.source === "xml") {
    const read = readXml(input.file);
    if (typeof read === "string") return { ok: false, error: read };
    params = read;
  } else {
    if (input.source === "linked") {
      const link = await repo.findLink(userId);
      if (!link || link.reauthRequiredAt)
        return { ok: false, error: "not_linked" };
    }
    params = input;
  }
  const jobId = await repo.createUserJob(userId, "mal_import", params);
  if (jobId === null) return { ok: false, error: "busy" };
  try {
    await sendUserJob("mal_import", jobId);
    return { ok: true };
  } catch (err) {
    logger.error({ userId, jobId, err }, "could not queue mal_import");
    await repo.deleteUserJob(jobId);
    return { ok: false, error: "unavailable" };
  }
}

/** An entry from either provider, in local words: what the merge needs. */
interface Imported {
  kind: MediaKind;
  externalId: number;
  title: string | null;
  entry: EntryFields;
  updatedAt: string | null;
}

const fields = (
  e: MalListEntry | AnilistListEntry,
  status: ListStatus,
): EntryFields => ({
  status,
  progress: e.progress,
  progressVolumes: e.progressVolumes,
  totalOverride: null,
  score: e.score,
  repeatCount: Math.min(e.repeatCount, SMALLINT_MAX),
  isRepeating: e.isRepeating,
  startedAt: e.startedAt,
  finishedAt: e.finishedAt,
  notes: e.notes,
});

const fromMal = (e: MalListEntry): Imported => ({
  kind: e.kind,
  externalId: e.malId,
  title: e.title,
  entry: fields(e, malToLocal(e.status)),
  updatedAt: e.updatedAt,
});

const fromAnilist = (e: AnilistListEntry): Imported => ({
  kind: e.kind,
  externalId: e.anilistId,
  title: e.title,
  entry: fields(e, anilistToLocal(e.status)),
  updatedAt: e.updatedAt,
});

async function collect(
  userId: string,
  params: ImportParams,
): Promise<Imported[]> {
  if (params.source === "xml") return params.entries.map(fromMal);
  if (params.source === "anilist") {
    const { username } = params;
    return (
      await Promise.all(
        KINDS.map((kind) => fetchAnilistUserList(kind, username)),
      )
    )
      .flat()
      .map(fromAnilist);
  }
  const read = async (owner: ListOwner) =>
    (await Promise.all(KINDS.map((kind) => fetchMalUserList(kind, owner))))
      .flat()
      .map(fromMal);
  return params.source === "linked"
    ? withMalToken(userId, (accessToken) => read({ accessToken }))
    : read({ username: params.username });
}

/** What the job tells the user when it can't run at all. */
function failureMessage(err: unknown, params: ImportParams | null) {
  const site = params?.source === "anilist" ? "AniList" : "MyAnimeList";
  if (err instanceof MalReauthError)
    return "MyAnimeList asks you to link your account again.";
  if (
    err instanceof ProviderHttpError &&
    (params?.source === "username" || params?.source === "anilist")
  ) {
    // AniList answers 404 for a private user too, and says so in the body.
    if (err.status === FORBIDDEN || err.message.includes("Private User"))
      return `${params.username}'s list isn't public on ${site}.`;
    if (err.status === NOT_FOUND)
      return `${site} has no user called ${params.username}.`;
  }
  return `${site} didn't answer. Try again in a few minutes.`;
}

type StatusCounts = Record<MediaKind, Partial<Record<ListStatus, number>>>;

/** Worker: runs one queued import. Never throws for a user's problem; the job row says what happened. */
export async function runImport(userJobId: number, signal: AbortSignal) {
  const job = await repo.claimUserJob(userJobId);
  if (!job) return { skipped: true };
  const log = logger.child({ userJobId, userId: job.userId });
  let params: ImportParams | null = null;
  try {
    params = paramsSchema.parse(job.params);
    const entries = await collect(job.userId, params);
    await repo.setJobProgress(userJobId, { total: entries.length, done: 0 });

    const provider =
      params.source === "anilist" ? ("anilist" as const) : ("mal" as const);
    const site = provider === "anilist" ? "AniList" : "MyAnimeList";
    const errors: UserJobError[] = [];
    const rows: repo.ImportRow[] = [];
    const perStatus: StatusCounts = { anime: {}, manga: {} };
    // Each missing title is a rate-limited provider request, so one import may only fetch this many.
    let fetchBudget: number = config.mal.importMaxMissingFetch;
    for (const kind of KINDS) {
      const ofKind = entries.filter((e) => e.kind === kind);
      const ids = ofKind.map((e) => e.externalId);
      let media = await repo.findMediaByExternal(provider, kind, ids);
      const missing = ids.filter((id) => !media.has(id));
      const toFetch = missing.slice(0, fetchBudget);
      fetchBudget -= toFetch.length;
      if (toFetch.length) {
        log.info(
          { kind, missing: missing.length, fetching: toFetch.length },
          "fetching titles the catalog lacks",
        );
        const keys = toFetch.map((id) => ({ provider, kind, id }));
        await (provider === "anilist"
          ? fetchMissingAnilist(keys, signal)
          : fetchMissingMal(keys, signal));
        media = await repo.findMediaByExternal(provider, kind, ids);
      }
      const notFetched = new Set(missing.slice(toFetch.length));
      for (const e of ofKind) {
        const mediaId = media.get(e.externalId);
        if (mediaId === undefined) {
          errors.push({
            kind,
            malId: e.externalId,
            provider,
            title: e.title ?? undefined,
            error: notFetched.has(e.externalId)
              ? "Not in the catalog yet"
              : `${site} no longer has this title`,
          });
          continue;
        }
        perStatus[kind][e.entry.status] =
          (perStatus[kind][e.entry.status] ?? 0) + 1;
        rows.push({
          mediaId,
          entry: e.entry,
          updatedAt: e.updatedAt ? new Date(e.updatedAt) : null,
        });
      }
    }

    const unique = collapseByMedia(rows);
    const mode: MergeMode =
      params.source === "xml" ? "fill_only" : "newer_wins";
    const totals = { inserted: 0, updated: 0, kept: 0 };
    for (let i = 0; i < unique.length; i += config.mal.importBatchSize) {
      signal.throwIfAborted();
      const counts = await repo.mergeImported(
        job.userId,
        unique.slice(i, i + config.mal.importBatchSize),
        (local, row) => importDecision(local, row.updatedAt, mode),
        params.source !== "xml",
      );
      totals.inserted += counts.inserted;
      totals.updated += counts.updated;
      totals.kept += counts.kept;
      await repo.setJobProgress(userJobId, {
        // Entries folded into another one (two AniList IDs, one title) count as done.
        done:
          errors.length +
          rows.length -
          unique.length +
          Math.min(i + config.mal.importBatchSize, unique.length),
      });
    }
    const report = {
      source: params.source,
      ...totals,
      failed: errors.length,
      skippedInFile: params.source === "xml" ? params.skipped : 0,
      perStatus,
    };
    await repo.finishUserJob(userJobId, {
      state: errors.length ? "partial" : "succeeded",
      errors,
      report,
    });
    if (params.source === "linked")
      await repo.stampLink(job.userId, "lastImportAt");
    log.info(report, "list import finished");
    return report;
  } catch (err) {
    log.error({ err }, "list import failed");
    await repo.finishUserJob(userJobId, {
      state: "failed",
      errors: [],
      report: { message: failureMessage(err, params) },
    });
    return { failed: true };
  }
}

/** Worker boot: a user job still `running` belongs to a worker that died (one worker, no retries). */
export const failOrphanedJobs = () => repo.failOrphanedJobs();
