"use client";

import { useState } from "react";
import { Chip, ChipGroup } from "@/components/ui/chip";
import type { GenreChip, GenreGroup } from "@/server/catalog/browse-service";

const GROUPS: { id: GenreGroup; heading: string }[] = [
  { id: "genre", heading: "Genres" },
  { id: "theme", heading: "Themes" },
  { id: "demographic", heading: "Demographics" },
];
/** DESIGN.md chip: past about 15 chips a group collapses to its first chips plus "Show all". */
const COLLAPSE_AT = 15;

/** GenreChips (plan 06): multi-select genre chips grouped by Genre / Theme / Demographic. */
export function GenreChips({
  genres,
  selected,
  onToggle,
}: {
  genres: GenreChip[];
  selected: readonly number[];
  onToggle: (id: number) => void;
}) {
  return (
    <div className="grid gap-4">
      {GROUPS.map(({ id, heading }) => {
        const items = genres.filter((g) => g.group === id);
        return (
          items.length > 0 && (
            <Group
              key={id}
              heading={heading}
              items={items}
              selected={selected}
              onToggle={onToggle}
            />
          )
        );
      })}
    </div>
  );
}

function Group({
  heading,
  items,
  selected,
  onToggle,
}: {
  heading: string;
  items: GenreChip[];
  selected: readonly number[];
  onToggle: (id: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const long = items.length > COLLAPSE_AT;
  const needle = query.trim().toLowerCase();
  const visible = !long
    ? items
    : expanded
      ? items.filter((g) => g.name.toLowerCase().includes(needle))
      : // Collapsed, a selected chip past the cut still shows.
        items.filter((g, i) => i < COLLAPSE_AT || selected.includes(g.id));
  return (
    <ChipGroup heading={heading}>
      {expanded && (
        <input
          type="search"
          aria-label={`Filter ${heading.toLowerCase()}`}
          placeholder={`Filter ${heading.toLowerCase()}`}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
          }}
          className="border-border-control bg-surface-1 placeholder:text-ink-subtle mb-1 h-11 w-full rounded-md border px-3 text-sm"
        />
      )}
      {visible.map((g) => (
        <Chip
          key={g.id}
          selected={selected.includes(g.id)}
          onSelect={() => {
            onToggle(g.id);
          }}
        >
          {g.name}
        </Chip>
      ))}
      {long && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => {
            setExpanded(!expanded);
            setQuery("");
          }}
          className="text-link min-h-11 px-1 text-sm font-medium"
        >
          {expanded ? "Show fewer" : `Show all ${String(items.length)}`}
        </button>
      )}
    </ChipGroup>
  );
}
