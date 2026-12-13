import type { MediaDetail } from "@/server/catalog/repo";
import {
  FORMAT_LABEL,
  ORG_ROLE_LABEL,
  PERSON_ROLE_LABEL,
  SEASON_LABEL,
  STATUS_LABEL,
} from "./labels";

export interface InfoRow {
  label: string;
  value: string;
}

/** Alternative titles beyond this are noise on a sidebar. */
const MAX_SYNONYMS = 5;

const date = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
});
// Catalog dates are plain `YYYY-MM-DD`: read them as UTC so no timezone shifts the day.
const day = (iso: string) => date.format(new Date(`${iso}T00:00:00Z`));

function span(m: MediaDetail): string | null {
  const start = m.startDate ? day(m.startDate) : m.startYear?.toString();
  if (!start) return null;
  const end = m.endDate ? day(m.endDate) : m.endYear?.toString();
  if (end && end !== start) return `${start} to ${end}`;
  return m.status === "releasing" && !end ? `${start} to present` : start;
}

function grouped(
  items: { name: string; role: string }[],
  labels: Record<string, string>,
): InfoRow[] {
  const byRole = Map.groupBy(items, (i) => i.role);
  return [...byRole].map(([role, list]) => ({
    label: labels[role] ?? role,
    value: list.map((i) => i.name).join(", "),
  }));
}

/** The sidebar facts, kind-aware, with every empty field left out (not "Unknown"). */
export function infoRows(m: MediaDetail): InfoRow[] {
  const rows: (InfoRow | null)[] = [
    m.format
      ? { label: "Format", value: FORMAT_LABEL[m.format] ?? m.format }
      : null,
    m.episodes ? { label: "Episodes", value: String(m.episodes) } : null,
    m.durationMin
      ? { label: "Duration", value: `${String(m.durationMin)} min` }
      : null,
    m.chapters ? { label: "Chapters", value: String(m.chapters) } : null,
    m.volumes ? { label: "Volumes", value: String(m.volumes) } : null,
    m.status
      ? { label: "Status", value: STATUS_LABEL[m.status] ?? m.status }
      : null,
    span(m)
      ? {
          label: m.kind === "anime" ? "Aired" : "Published",
          value: span(m) ?? "",
        }
      : null,
    m.season && m.seasonYear
      ? {
          label: "Season",
          value: `${SEASON_LABEL[m.season] ?? m.season} ${String(m.seasonYear)}`,
        }
      : null,
    ...grouped(m.people, PERSON_ROLE_LABEL),
    ...grouped(m.orgs, ORG_ROLE_LABEL),
    m.synonyms.length
      ? {
          label: "Also known as",
          value: m.synonyms.slice(0, MAX_SYNONYMS).join(" · "),
        }
      : null,
  ];
  return rows.filter((r): r is InfoRow => r !== null);
}
