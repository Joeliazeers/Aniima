import { config } from "@/config";
import { mediaInput } from "@/server/admin/media/input";

// Admin → Bulk import (04 §4.2): JSON array or CSV text → rows the media form's own schema accepts.
// Pure. CSV columns are the form's field names; `synonyms` and `genreIds` take "|"-separated values.

export type BulkError = { row: number; message: string };
export type BulkParsed =
  | { ok: true; rows: Record<string, unknown>[] }
  | { ok: false; message: string };

/** RFC 4180-ish: quoted fields may hold commas, quotes ("") and newlines. */
export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text.charAt(i + 1) === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text.charAt(i + 1) === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((v) => v !== "")) out.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v !== "")) out.push(row);
  return out;
}

const pipes = (v: string) =>
  v
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);

export function parseBulk(text: string): BulkParsed {
  const body = text.trim();
  if (body === "") return { ok: false, message: "Nothing to import." };
  if (body.length > config.admin.bulkMaxBytes)
    return { ok: false, message: "That is over the size limit." };
  let rows: unknown[];
  if (body.startsWith("[")) {
    try {
      const json: unknown = JSON.parse(body);
      rows = Array.isArray(json) ? (json as unknown[]) : [];
    } catch {
      return { ok: false, message: "That is not valid JSON." };
    }
  } else {
    const [header, ...records] = parseCsv(body);
    rows = records.map((record) =>
      Object.fromEntries(
        (header ?? []).map((name, i) => {
          const value = record[i] ?? "";
          const key = name.trim();
          return [
            key,
            key === "synonyms"
              ? pipes(value).join("\n")
              : key === "genreIds"
                ? pipes(value)
                : key === "isNsfw"
                  ? ["1", "true", "yes", "on"].includes(value.toLowerCase())
                  : value,
          ];
        }),
      ),
    );
  }
  if (rows.length === 0) return { ok: false, message: "No rows found." };
  if (rows.length > config.admin.bulkMaxRows)
    return {
      ok: false,
      message: `At most ${String(config.admin.bulkMaxRows)} rows per import.`,
    };
  const objects = rows.map((r) =>
    typeof r === "object" && r !== null && !Array.isArray(r)
      ? // JSON null means "not given", like a blank CSV cell.
        Object.fromEntries(
          Object.entries(r as Record<string, unknown>).filter(
            ([, v]) => v !== null,
          ),
        )
      : null,
  );
  const bad = objects.indexOf(null);
  if (bad >= 0)
    return { ok: false, message: `Row ${String(bad + 1)} is not an object.` };
  return { ok: true, rows: objects as Record<string, unknown>[] };
}

/** Every row through the media form's schema: the parsed inputs, or each row's first problems. */
export function validateBulk(rows: Record<string, unknown>[]) {
  const errors: BulkError[] = [];
  const inputs = rows.map((row, i) => {
    const parsed = mediaInput.safeParse({
      synonyms: [],
      genreIds: [],
      ...row,
    });
    if (parsed.success) return parsed.data;
    for (const issue of parsed.error.issues.slice(0, 3))
      errors.push({
        row: i + 1,
        message: `${String(issue.path[0] ?? "row")}: ${issue.message}`,
      });
    return null;
  });
  return { inputs, errors };
}
