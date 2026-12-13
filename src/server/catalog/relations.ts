import type { relationType } from "@/server/db/schema";

export type Relation = (typeof relationType.enumValues)[number];

// A stored row (media, related, r) means "related is media's r". Read from the related side the label
// flips (docs/plan/02, media_relation). `parent` flips to side_story: the row can't say which of
// side_story/spin_off the child was, and side_story is the broader word.
const INVERSE: Record<Relation, Relation> = {
  prequel: "sequel",
  sequel: "prequel",
  side_story: "parent",
  spin_off: "parent",
  parent: "side_story",
  adaptation: "adaptation",
  alternative: "alternative",
  other: "other",
};
export const inverseRelation = (r: Relation): Relation => INVERSE[r];

/** Display order of the relation groups: story order first, loose links last. */
export const RELATION_ORDER: readonly Relation[] = [
  "prequel",
  "sequel",
  "parent",
  "side_story",
  "spin_off",
  "adaptation",
  "alternative",
  "other",
];
