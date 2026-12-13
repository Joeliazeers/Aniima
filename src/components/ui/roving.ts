import type { KeyboardEvent } from "react";

const STEP: Record<string, 1 | -1> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/** The index a roving-tabindex group moves to, or null when the key is not ours. */
export function nextIndex(
  key: string,
  current: number,
  count: number,
): number | null {
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  const step = STEP[key];
  return step === undefined ? null : (current + step + count) % count;
}

/** Arrow/Home/End on a group of `[data-roving]` buttons: select and focus the target. */
export function onRovingKeyDown(
  event: KeyboardEvent<HTMLElement>,
  ids: string[],
  value: string,
  select: (id: string) => void,
) {
  const buttons =
    event.currentTarget.querySelectorAll<HTMLElement>("[data-roving]");
  const next = nextIndex(event.key, ids.indexOf(value), ids.length);
  if (next === null) return;
  event.preventDefault();
  select(ids[next] ?? "");
  buttons[next]?.focus();
}
