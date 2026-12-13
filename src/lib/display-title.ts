/** Korean and Chinese comics read better under their English title; the romanized one becomes the alternative. */
const ENGLISH_FIRST = new Set<string>(["manhwa", "manhua"]);

interface Titled {
  format: string | null;
  titleRomaji: string;
  titleEnglish: string | null;
}

/** The title screens lead with. Display only: the stored titles, search and MAL sync keep using all of them. */
export const displayTitle = (m: Titled) =>
  m.format && ENGLISH_FIRST.has(m.format) && m.titleEnglish
    ? m.titleEnglish
    : m.titleRomaji;

/** The other of English/romaji (when it differs), shown under the lead title as its alternative. */
export const alternativeTitle = (m: Titled) => {
  const lead = displayTitle(m);
  const other = lead === m.titleRomaji ? m.titleEnglish : m.titleRomaji;
  return other && other !== lead ? other : null;
};
