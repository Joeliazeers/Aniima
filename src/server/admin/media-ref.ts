// Quick add input (DESIGN.md "Admin"): a MAL or AniList URL, or a bare ID with a chosen provider and kind.
// Pure, so the form can mirror a pasted URL into its provider and kind controls.

export type RefProvider = "anilist" | "mal";
export type RefKind = "anime" | "manga";
export interface MediaRef {
  provider: RefProvider;
  kind: RefKind;
  id: number;
}

const HOSTS: Record<string, RefProvider> = {
  "anilist.co": "anilist",
  "myanimelist.net": "mal",
};
const MAX_ID = 2_147_483_647; // media_external_id.external_id is an integer
const BARE_ID = /^\d{1,10}$/;

const validId = (text: string) => {
  const id = Number(text);
  return BARE_ID.test(text) && id > 0 && id <= MAX_ID ? id : null;
};

/** A provider URL decides provider and kind; a bare ID takes them from `fallback`. Null = unreadable. */
export function parseMediaRef(
  input: string,
  fallback: { provider: RefProvider; kind: RefKind },
): MediaRef | null {
  const text = input.trim();
  const bare = validId(text);
  if (bare !== null) return { ...fallback, id: bare };
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const provider = HOSTS[url.hostname.replace(/^www\./, "")];
  const [kind, idText] = url.pathname.split("/").filter(Boolean);
  const id = idText === undefined ? null : validId(idText);
  if (!provider || (kind !== "anime" && kind !== "manga") || id === null)
    return null;
  return { provider, kind, id };
}
