// Synopsis sanitizing, docs/plan/03-data-ingestion.md. The only HTML ever rendered with dangerouslySetInnerHTML.

// shortcut: only the named entities seen in provider synopses; any other `&name;` stays visible as text. Add names here if one shows up.
const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
};
const MAX_CODE_POINT = 0x10ffff;
const HEX = 16;
const DECIMAL = 10;

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

// Exact escaped forms of <br>, <br/>, <br />, <i>, </i>, <b>, </b>; no attributes can match.
const ALLOWED_TAG = /&lt;(br|br\/|br \/|i|\/i|b|\/b)&gt;/g;

function decodeEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (match, entity: string) => {
      if (!entity.startsWith("#")) return NAMED_ENTITIES[entity] ?? match;
      const codePoint = entity.startsWith("#x")
        ? parseInt(entity.slice(2), HEX)
        : parseInt(entity.slice(1), DECIMAL);
      return codePoint > 0 && codePoint <= MAX_CODE_POINT
        ? String.fromCodePoint(codePoint)
        : match;
    },
  );
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);

/** Restores the allowed tags, drops closers with no opener, closes what is left open. */
function restoreAllowedTags(escaped: string): string {
  const open: string[] = [];
  const restored = escaped.replace(ALLOWED_TAG, (_match, tag: string) => {
    if (tag.startsWith("br")) return "<br>";
    if (!tag.startsWith("/")) {
      open.push(tag);
      return `<${tag}>`;
    }
    const at = open.lastIndexOf(tag.slice(1));
    if (at === -1) return "";
    open.splice(at, 1);
    return `<${tag}>`;
  });
  return (
    restored +
    open
      .reverse()
      .map((tag) => `</${tag}>`)
      .join("")
  );
}

const emptyToNull = (text: string) => (text.trim() === "" ? null : text.trim());

/** Provider HTML (AniList): decode → escape everything → restore <br>/<i>/<b> → balance. */
export function sanitizeSynopsis(html: string | null | undefined) {
  if (html == null) return null;
  return emptyToNull(restoreAllowedTags(escapeHtml(decodeEntities(html))));
}

/** Provider plain text (MAL): escape, newlines → <br>. */
export function synopsisFromPlainText(text: string | null | undefined) {
  const trimmed = text?.trim();
  return trimmed ? escapeHtml(trimmed).replace(/\r?\n/g, "<br>") : null;
}

/** Admin media form: the stored synopsis as editable text (entities decoded, <br> as line breaks). */
export function synopsisForEditing(html: string | null) {
  return html == null
    ? null
    : decodeEntities(html.replace(/<br\s*\/?>\n?/gi, "\n"));
}

/** Admin media form: typed text back to stored HTML (line breaks → <br>, then the import sanitizer). */
export function synopsisFromEditing(text: string | null | undefined) {
  return sanitizeSynopsis(text?.replace(/\r?\n/g, "<br>"));
}
