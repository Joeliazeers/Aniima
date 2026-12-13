"use client";

import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Chip, ChipChoice, ChipGroup } from "@/components/ui/chip";
import { NavLink } from "@/components/ui/nav-link";
import { Segmented } from "@/components/ui/segmented";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";

const GENRES = ["Action", "Comedy", "Drama", "Slice of Life"];

export function Gallery() {
  const [tab, setTab] = useState("anime");
  const [view, setView] = useState("table");
  const [genres, setGenres] = useState<string[]>(["Drama"]);
  const [status, setStatus] = useState("all");
  const [rows, setRows] = useState([true, false]);
  const [on, setOn] = useState(false);
  const [score, setScore] = useState(7);
  const [committed, setCommitted] = useState(7);
  const selected = rows.filter(Boolean).length;

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-8 p-6">
      <Tabs
        label="Kind"
        value={tab}
        onValueChange={setTab}
        items={[
          { id: "anime", label: "Anime" },
          { id: "manga", label: "Manga" },
        ]}
      />
      <Segmented
        label="View"
        value={view}
        onValueChange={setView}
        items={[
          { id: "table", label: "Table" },
          { id: "grid", label: "Grid" },
        ]}
      />
      <ChipGroup heading="Genre">
        {GENRES.map((g) => (
          <Chip
            key={g}
            selected={genres.includes(g)}
            count={12}
            onSelect={() => {
              setGenres((cur) =>
                cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g],
              );
            }}
          >
            {g}
          </Chip>
        ))}
      </ChipGroup>
      <ChipChoice
        label="List status"
        value={status}
        onValueChange={setStatus}
        items={[
          { id: "watching", label: "Watching", count: 4 },
          { id: "completed", label: "Completed", count: 12 },
          { id: "plan", label: "Plan", count: 0 },
          { id: "paused", label: "Paused", count: 1 },
          { id: "dropped", label: "Dropped", count: 2 },
          { id: "all", label: "All", count: 19 },
        ]}
      />
      <div className="flex flex-col items-start">
        <Checkbox
          aria-label="Select all"
          checked={selected === rows.length}
          indeterminate={selected > 0 && selected < rows.length}
          onCheckedChange={(c) => {
            setRows(rows.map(() => c));
          }}
        />
        {rows.map((r, i) => (
          <Checkbox
            key={i}
            checked={r}
            onCheckedChange={(c) => {
              setRows(rows.map((x, j) => (j === i ? c : x)));
            }}
          >
            Row {i + 1}
          </Checkbox>
        ))}
      </div>
      <Switch label="Show NSFW" checked={on} onCheckedChange={setOn} />
      <Slider
        label="Minimum rating"
        min={0}
        max={10}
        step={0.5}
        pageStep={1}
        value={score}
        onValueChange={setScore}
        onCommit={setCommitted}
        valueText={(v) => `${String(v)} and up`}
      />
      <p data-testid="committed">Committed {committed}</p>
      <nav className="flex gap-2">
        <NavLink href="/dev/selection">Selection</NavLink>
        <NavLink href="/dev">Dev</NavLink>
        <NavLink href="/browse">Browse</NavLink>
      </nav>
    </main>
  );
}
