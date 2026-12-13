import { z } from "zod";
import { config } from "@/config";
import { malEnv } from "@/lib/env";
import { ProviderHttpError } from "../fetch";
import type { MediaKind } from "../types";
import { MAL_API, malSend } from "./client";

// A user's MAL list (docs/plan/03, "Import"): the API (linked or public) and the XML export, both
// normalized to MalListEntry here. Statuses stay MAL's own words; server/mal/status-map.ts maps them.

/** MAL's status words, as the API spells them. The XML export's labels are converted to these. */
export const MAL_STATUSES = [
  "watching",
  "reading",
  "completed",
  "on_hold",
  "dropped",
  "plan_to_watch",
  "plan_to_read",
] as const;
export type MalStatus = (typeof MAL_STATUSES)[number];

export interface MalListEntry {
  kind: MediaKind;
  malId: number;
  title: string | null;
  status: MalStatus;
  /** null = not scored (MAL sends 0). */
  score: number | null;
  progress: number;
  progressVolumes: number;
  isRepeating: boolean;
  repeatCount: number;
  /** `YYYY-MM-DD`; a partial MAL date ("2020-05") or none is null. */
  startedAt: string | null;
  finishedAt: string | null;
  notes: string | null;
  /** ISO time of MAL's last change; the XML export has none. */
  updatedAt: string | null;
}

const FULL_DATE = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: string | null | undefined) =>
  v && FULL_DATE.test(v) && !v.startsWith("0000") && !v.endsWith("-00")
    ? v
    : null;
const scoreOf = (n: number) =>
  n >= config.list.scoreMin ? Math.min(n, config.list.scoreMax) : null;
const text = (v: string | null | undefined) =>
  v?.trim().slice(0, config.list.notesMaxLength) || null;

const count = z.number().int().nonnegative().catch(0);
const listStatus = z.object({
  status: z.enum(MAL_STATUSES),
  score: count,
  num_episodes_watched: count.optional(),
  num_chapters_read: count.optional(),
  num_volumes_read: count.optional(),
  is_rewatching: z.boolean().optional(),
  is_rereading: z.boolean().optional(),
  num_times_rewatched: count.optional(),
  num_times_reread: count.optional(),
  start_date: z.string().optional(),
  finish_date: z.string().optional(),
  comments: z.string().optional(),
  updated_at: z.string().optional(),
});
const listPage = z.object({
  data: z.array(
    z.object({
      node: z.object({
        id: z.number().int().positive(),
        title: z.string().optional(),
      }),
      list_status: listStatus,
    }),
  ),
  paging: z.object({ next: z.string().optional() }).optional(),
});

const FIELDS: Record<MediaKind, string> = {
  anime:
    "list_status{status,score,num_episodes_watched,is_rewatching,num_times_rewatched,start_date,finish_date,comments,updated_at},num_episodes",
  manga:
    "list_status{status,score,num_chapters_read,num_volumes_read,is_rereading,num_times_reread,start_date,finish_date,comments,updated_at},num_chapters,num_volumes",
};

function fromApi(
  kind: MediaKind,
  item: z.infer<typeof listPage>["data"][number],
): MalListEntry {
  const s = item.list_status;
  return {
    kind,
    malId: item.node.id,
    title: item.node.title ?? null,
    status: s.status,
    score: scoreOf(s.score),
    progress:
      (kind === "anime" ? s.num_episodes_watched : s.num_chapters_read) ?? 0,
    progressVolumes: s.num_volumes_read ?? 0,
    isRepeating: (kind === "anime" ? s.is_rewatching : s.is_rereading) ?? false,
    repeatCount:
      (kind === "anime" ? s.num_times_rewatched : s.num_times_reread) ?? 0,
    startedAt: day(s.start_date),
    finishedAt: day(s.finish_date),
    notes: text(s.comments),
    updatedAt: s.updated_at ?? null,
  };
}

/** Whose list: the linked account (`@me`, Bearer token) or a public username (client ID only). */
export type ListOwner = { accessToken: string } | { username: string };

/** Every entry of one kind, all pages (1000 per page, NSFW included, as plan 03 asks). */
export async function fetchMalUserList(
  kind: MediaKind,
  owner: ListOwner,
): Promise<MalListEntry[]> {
  const who = "username" in owner ? encodeURIComponent(owner.username) : "@me";
  const headers: Record<string, string> =
    "username" in owner
      ? { "X-MAL-CLIENT-ID": malEnv().MAL_CLIENT_ID }
      : { authorization: `Bearer ${owner.accessToken}` };
  const entries: MalListEntry[] = [];
  let url: string | undefined =
    `${MAL_API}/users/${who}/${kind}list?nsfw=true&limit=${String(config.mal.listPageSize)}` +
    `&fields=${encodeURIComponent(FIELDS[kind])}`;
  while (url) {
    const response = await malSend(url, { headers });
    if (!response.ok)
      throw new ProviderHttpError(
        response.status,
        `MAL ${kind}list HTTP ${String(response.status)}`,
      );
    const page = listPage.parse(await response.json());
    entries.push(...page.data.map((item) => fromApi(kind, item)));
    const next = page.paging?.next;
    // Only ever follow MAL's own API: the next link comes from a response body.
    url = next?.startsWith(`${MAL_API}/`) ? next : undefined;
  }
  return entries;
}

// ---- XML export (myanimelist.net/panel.php?go=export) ----

const XML_STATUS: Record<string, MalStatus> = {
  watching: "watching",
  reading: "reading",
  completed: "completed",
  "on-hold": "on_hold",
  dropped: "dropped",
  "plan to watch": "plan_to_watch",
  "plan to read": "plan_to_read",
};

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};
/** CDATA is taken as is; anything else has its XML entities decoded. */
function decode(v: string) {
  const cdata = /^<!\[CDATA\[([\s\S]*)\]\]>$/.exec(v.trim());
  if (cdata) return (cdata[1] ?? "").trim();
  return v
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, code: string) =>
      /^#x/i.test(code)
        ? String.fromCodePoint(parseInt(code.slice(2), 16))
        : code.startsWith("#")
          ? String.fromCodePoint(Number(code.slice(1)))
          : (ENTITIES[code] ?? whole),
    )
    .trim();
}

function field(block: string, tag: string): string | undefined {
  const match = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(block);
  return match?.[1] === undefined ? undefined : decode(match[1]);
}
const int = (v: string | undefined) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : 0;
};

export interface XmlParseResult {
  entries: MalListEntry[];
  /** Blocks without a usable MAL ID or status, counted for the report. */
  skipped: number;
}

/**
 * MAL's XML export: a flat, fixed format, read with one regex per field rather than a new dependency.
 * Anime and manga exports share the shape with different tag names.
 */
export function parseMalXml(xml: string): XmlParseResult {
  if (!/<myanimelist>/.test(xml)) throw new Error("not a MyAnimeList export");
  const entries: MalListEntry[] = [];
  let skipped = 0;
  for (const [, kind, block = ""] of xml.matchAll(
    /<(anime|manga)>([\s\S]*?)<\/\1>/g,
  )) {
    const anime = kind === "anime";
    const malId = int(
      field(block, anime ? "series_animedb_id" : "manga_mangadb_id"),
    );
    const status = XML_STATUS[(field(block, "my_status") ?? "").toLowerCase()];
    if (!malId || !status) {
      skipped++;
      continue;
    }
    entries.push({
      kind: anime ? "anime" : "manga",
      malId,
      title: field(block, anime ? "series_title" : "manga_title") ?? null,
      status,
      score: scoreOf(int(field(block, "my_score"))),
      progress: int(
        field(block, anime ? "my_watched_episodes" : "my_read_chapters"),
      ),
      progressVolumes: anime ? 0 : int(field(block, "my_read_volumes")),
      isRepeating:
        field(block, anime ? "my_rewatching" : "my_rereading") === "1",
      repeatCount: int(
        field(block, anime ? "my_times_watched" : "my_times_read"),
      ),
      startedAt: day(field(block, "my_start_date")),
      finishedAt: day(field(block, "my_finish_date")),
      notes: text(field(block, "my_comments")),
      updatedAt: null,
    });
  }
  return { entries, skipped };
}

// ---- Sync (local -> MAL) ----

/** The form fields MAL's PATCH my_list_status takes (they differ from the names it sends back). */
export type MalStatusUpdate = Record<string, string>;

/** One entry's status on MAL (docs/plan/03, "Sync button"). Deletes are never sent. */
export async function updateMalListStatus(
  kind: MediaKind,
  malId: number,
  accessToken: string,
  fields: MalStatusUpdate,
) {
  const response = await malSend(
    `${MAL_API}/${kind}/${String(malId)}/my_list_status`,
    {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(fields),
    },
  );
  if (!response.ok)
    throw new ProviderHttpError(
      response.status,
      `MAL my_list_status HTTP ${String(response.status)}: ${(await response.text()).slice(0, 200)}`,
    );
}
