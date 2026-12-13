/** docs/plan/10 Keyboard: what a key press does inside the shell. */
export type ShellAction =
  | { type: "go"; href: string }
  | { type: "back" | "forward" | "sidebar" | "reload" | "fullscreen" };

const SECTIONS = ["/home", "/browse", "/list", "/discover"];

type Keys = Pick<
  KeyboardEvent,
  "key" | "code" | "repeat" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey"
>;

/**
 * Every shortcut is a modifier combo or F11, so none of them eats a typed character. Ctrl+K (palette) and
 * Ctrl+Z (list undo) stay with their owners. Signed-out windows have no sidebar and no sections to jump to.
 */
export function shellShortcut(e: Keys, signedIn: boolean): ShellAction | null {
  const key = e.key.toLowerCase();
  if (e.shiftKey || e.metaKey) return null;
  if (e.altKey && !e.ctrlKey) {
    if (key === "arrowleft") return { type: "back" };
    if (key === "arrowright") return { type: "forward" };
    return null;
  }
  if (e.ctrlKey && !e.altKey) {
    // A held key would reload-loop or flicker the sidebar.
    if (e.repeat) return null;
    if (key === "r") return { type: "reload" };
    if (!signedIn) return null;
    // Digits by physical key: on AZERTY Ctrl+1 reports key "&".
    const digit = /^Digit([1-4])$/.exec(e.code)?.[1];
    const section = digit && SECTIONS[Number(digit) - 1];
    if (section) return { type: "go", href: section };
    if (key === ",") return { type: "go", href: "/settings" };
    if (key === "b") return { type: "sidebar" };
    return null;
  }
  return !e.ctrlKey && !e.altKey && key === "f11"
    ? { type: "fullscreen" }
    : null;
}
