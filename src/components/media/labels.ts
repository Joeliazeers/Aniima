// Display names for catalog enums. One place, so cards, chips and the detail page agree (docs/plan/06, i18n).

export const FORMAT_LABEL: Record<string, string> = {
  tv: "TV",
  tv_short: "TV short",
  movie: "Movie",
  ova: "OVA",
  ona: "ONA",
  special: "Special",
  music: "Music",
  manga: "Manga",
  manhwa: "Manhwa",
  manhua: "Manhua",
  novel: "Novel",
  light_novel: "Light novel",
  one_shot: "One-shot",
  doujin: "Doujin",
};

export const STATUS_LABEL: Record<string, string> = {
  not_yet_released: "Not yet released",
  releasing: "Releasing",
  finished: "Finished",
  hiatus: "Hiatus",
  cancelled: "Cancelled",
};

export const SEASON_LABEL: Record<string, string> = {
  winter: "Winter",
  spring: "Spring",
  summer: "Summer",
  fall: "Fall",
};

/** Plural-neutral: the row lists one or several names. */
export const ORG_ROLE_LABEL: Record<string, string> = {
  animation_studio: "Studios",
  producer: "Producers",
  publisher: "Publishers",
  serialization: "Serialization",
};

export const PERSON_ROLE_LABEL: Record<string, string> = {
  story: "Story",
  art: "Art",
  story_art: "Story & art",
};

/** Group headings on the detail page, from this title's point of view. */
export const RELATION_LABEL: Record<string, string> = {
  prequel: "Prequel",
  sequel: "Sequel",
  parent: "Parent story",
  side_story: "Side story",
  spin_off: "Spin-off",
  adaptation: "Adaptation",
  alternative: "Alternative version",
  other: "Related",
};
