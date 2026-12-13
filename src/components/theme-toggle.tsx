"use client";

import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { MonitorIcon, MoonIcon, SunIcon } from "@/components/ui/icons";
import { Segmented, type SegmentItem } from "@/components/ui/segmented";

const ITEMS: SegmentItem[] = [
  { id: "system", label: "System", icon: <MonitorIcon className="size-4" /> },
  { id: "light", label: "Light", icon: <SunIcon className="size-4" /> },
  { id: "dark", label: "Dark", icon: <MoonIcon className="size-4" /> },
];

const noop = () => () => undefined;

/** System / Light / Dark (docs/plan/04 §4.6). The choice lives in localStorage, so it is unknown until hydration. */
export function ThemeToggle({ labels }: { labels: "visible" | "hidden" }) {
  const { theme, setTheme } = useTheme();
  const hydrated = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  return (
    <Segmented
      label="Theme"
      items={ITEMS}
      value={hydrated ? (theme ?? "system") : ""}
      onValueChange={setTheme}
      labels={labels}
    />
  );
}
