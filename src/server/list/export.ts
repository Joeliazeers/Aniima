import { localToMal } from "@/server/mal/status-map";
import type { MalStatus } from "@/server/providers/mal/user-list";
import * as repo from "./repo";
import type { ExportRow } from "./repo";

export const exportRows = repo.findExportRows;

export function toJson(rows: readonly ExportRow[]): string {
  return JSON.stringify({ exportedFrom: "aniima", entries: rows }, null, 2);
}

// MAL's XML import wants these labels, not the API's snake_case values.
const XML_STATUS: Record<MalStatus, string> = {
  watching: "Watching",
  reading: "Reading",
  completed: "Completed",
  on_hold: "On-Hold",
  dropped: "Dropped",
  plan_to_watch: "Plan to Watch",
  plan_to_read: "Plan to Read",
};

const NO_DATE = "0000-00-00";

// XML 1.0 forbids C0 controls other than tab/LF/CR, raw or escaped: one pasted in a note breaks MAL's parser.
const XML_ILLEGAL = /[\x00-\x08\x0B\x0C\x0E-\x1F]/g;
const escapeXml = (text: string) =>
  text
    .replace(XML_ILLEGAL, "")
    .replace(/[&<>"']/g, (c) => `&#${String(c.charCodeAt(0))};`);

/** Titles without a MAL id (custom entries, MAL-less catalog rows) can't be imported by MAL and are skipped. */
export function toMalXml(rows: readonly ExportRow[]): string {
  const entries = rows.flatMap((r) => {
    if (r.malId === null) return [];
    const common = `<my_start_date>${r.startedAt ?? NO_DATE}</my_start_date><my_finish_date>${r.finishedAt ?? NO_DATE}</my_finish_date><my_score>${String(r.score ?? 0)}</my_score><my_status>${XML_STATUS[localToMal(r.kind, r.status)]}</my_status><my_comments>${escapeXml(r.notes ?? "")}</my_comments><update_on_import>1</update_on_import>`;
    const title = escapeXml(r.title);
    return r.kind === "anime"
      ? [
          `<anime><series_animedb_id>${String(r.malId)}</series_animedb_id><series_title>${title}</series_title><my_watched_episodes>${String(r.progress)}</my_watched_episodes><my_times_watched>${String(r.repeatCount)}</my_times_watched>${common}</anime>`,
        ]
      : [
          `<manga><manga_mangadb_id>${String(r.malId)}</manga_mangadb_id><manga_title>${title}</manga_title><my_read_chapters>${String(r.progress)}</my_read_chapters><my_read_volumes>${String(r.progressVolumes)}</my_read_volumes><my_times_read>${String(r.repeatCount)}</my_times_read>${common}</manga>`,
        ];
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<myanimelist>\n${entries.join("\n")}\n</myanimelist>\n`;
}
