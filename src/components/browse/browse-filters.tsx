"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useState } from "react";
import {
  FORMAT_LABEL,
  SEASON_LABEL,
  STATUS_LABEL,
} from "@/components/media/labels";
import { Chip, ChipChoice, ChipGroup } from "@/components/ui/chip";
import { Segmented } from "@/components/ui/segmented";
import { Slider } from "@/components/ui/slider";
import { Tabs } from "@/components/ui/tabs";
import {
  FORMATS,
  SEASONS,
  SORTS,
  STATUSES,
  browseQueryString,
  type BrowseFilter,
  type Kind,
  type Sort,
} from "@/server/catalog/browse-query";
import type { GenreChip } from "@/server/catalog/browse-service";

const SCORE = { min: 0, max: 10, step: 0.5, page: 1 };
const SORT_LABEL: Record<Sort, string> = {
  popularity: "Popular",
  score: "Score",
  newest: "Newest",
};
const toggle = <T extends string>(list: T[], item: T) =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

/** The only client leaf of /browse: every control writes the URL (router.replace), the server renders the rest. */
export function BrowseFilters({
  filter,
  genres,
  debounceMs,
}: {
  filter: BrowseFilter;
  genres: GenreChip[];
  debounceMs: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Drafts exist only while a control is being edited; otherwise the URL (props) is the single truth.
  const [draftQ, setDraftQ] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [draftScore, setDraftScore] = useState<number | null>(null);
  const [draftYear, setDraftYear] = useState<string | null>(null);
  // Typed text not yet in the URL travels with every other change, so a quick chip click keeps it.
  const q = draftQ === null ? filter.q : draftQ.trim().replace(/\s+/g, " ");
  // Kept after blur until the URL catches up: clearing it earlier dropped a pending search.
  if (draftQ !== null && !typing && q === filter.q) setDraftQ(null);

  const go = (next: BrowseFilter) => {
    const query = browseQueryString(next);
    router.replace(query ? `/browse?${query}` : "/browse", { scroll: false });
  };
  // The last q sent: a chip click already carried it, so the debounce must not resend it over the stale URL.
  const [sentQ, setSentQ] = useState<string | null>(null);
  const set = (patch: Partial<BrowseFilter>) => {
    go({ ...filter, q, ...patch });
    setSentQ(q);
  };
  const sendQ = useEffectEvent(() => {
    if (q !== filter.q && q !== sentQ) set({});
  });

  useEffect(() => {
    if (draftQ === null) return;
    const timer = setTimeout(sendQ, debounceMs);
    return () => {
      clearTimeout(timer);
    };
  }, [draftQ, debounceMs]);

  const year = draftYear ?? (filter.year ? String(filter.year) : "");
  const commitYear = () => {
    const n = Number(year);
    setDraftYear(null);
    set(
      Number.isInteger(n) && n > 0
        ? { year: n }
        : { year: undefined, season: undefined },
    );
  };
  const active =
    filter.format.length +
    filter.genre.length +
    filter.status.length +
    (filter.year ? 1 : 0) +
    (filter.score ? 1 : 0);

  return (
    <aside
      aria-label="Search and filters"
      className="flex flex-col gap-4 lg:sticky lg:top-4 lg:w-72 lg:shrink-0"
    >
      <h2 className="sr-only">Search and filters</h2>
      <Tabs
        label="Kind"
        value={filter.kind}
        onValueChange={(kind) => {
          // Formats and seasons belong to one kind.
          set({ kind: kind as Kind, format: [], season: undefined });
        }}
        items={[
          { id: "anime", label: "Anime" },
          { id: "manga", label: "Manga" },
        ]}
      />
      <input
        type="search"
        aria-label="Search titles"
        placeholder="Search titles"
        value={draftQ ?? filter.q}
        onChange={(e) => {
          setDraftQ(e.target.value);
        }}
        onFocus={() => {
          setTyping(true);
        }}
        onBlur={() => {
          setTyping(false);
        }}
        className="border-border-control bg-surface-1 placeholder:text-ink-subtle h-11 rounded-md border px-3"
      />
      <Segmented
        label="Sort by"
        value={filter.sort}
        onValueChange={(sort) => {
          set({ sort: sort as Sort });
        }}
        items={SORTS.map((id) => ({ id, label: SORT_LABEL[id] }))}
      />
      <button
        type="button"
        aria-expanded={open}
        aria-controls="browse-filters"
        onClick={() => {
          setOpen(!open);
        }}
        className="bg-surface-1 border-border-control min-h-11 rounded-md border px-4 text-left text-sm font-medium lg:hidden"
      >
        Filters{active ? ` (${String(active)})` : ""}
      </button>
      <div
        id="browse-filters"
        className={`${open ? "flex" : "hidden"} flex-col gap-4 lg:flex`}
      >
        <ChipGroup heading="Format">
          {FORMATS[filter.kind].map((f) => (
            <Chip
              key={f}
              selected={filter.format.includes(f)}
              onSelect={() => {
                set({ format: toggle(filter.format, f) });
              }}
            >
              {FORMAT_LABEL[f] ?? f}
            </Chip>
          ))}
        </ChipGroup>
        <ChipGroup heading="Status">
          {STATUSES.map((s) => (
            <Chip
              key={s}
              selected={filter.status.includes(s)}
              onSelect={() => {
                set({ status: toggle(filter.status, s) });
              }}
            >
              {STATUS_LABEL[s] ?? s}
            </Chip>
          ))}
        </ChipGroup>
        <ChipGroup heading="Genre">
          {genres.map((g) => (
            <Chip
              key={g.slug}
              selected={filter.genre.includes(g.slug)}
              onSelect={() => {
                set({ genre: toggle(filter.genre, g.slug) });
              }}
            >
              {g.name}
            </Chip>
          ))}
        </ChipGroup>
        <label className="text-sm font-medium">
          Year
          <input
            type="number"
            inputMode="numeric"
            value={year}
            onChange={(e) => {
              setDraftYear(e.target.value);
            }}
            onBlur={commitYear}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitYear();
            }}
            className="border-border-control bg-surface-1 mt-1 block h-11 w-28 rounded-md border px-3 tabular-nums"
          />
        </label>
        {filter.kind === "anime" && filter.year && (
          <ChipChoice
            label="Season"
            value={filter.season ?? "any"}
            onValueChange={(id) => {
              set({ season: SEASONS.find((s) => s === id) });
            }}
            items={[
              { id: "any", label: "Any" },
              ...SEASONS.map((id) => ({ id, label: SEASON_LABEL[id] ?? id })),
            ]}
          />
        )}
        <Slider
          label="Minimum score"
          value={draftScore ?? filter.score ?? 0}
          onValueChange={setDraftScore}
          onCommit={(value) => {
            setDraftScore(null);
            set({ score: value || undefined });
          }}
          min={SCORE.min}
          max={SCORE.max}
          step={SCORE.step}
          pageStep={SCORE.page}
          valueText={(v) => (v ? v.toFixed(1) : "Any")}
        />
      </div>
    </aside>
  );
}
