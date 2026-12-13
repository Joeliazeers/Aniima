import { describe, expect, it } from "vitest";
import { shellShortcut } from "@/components/desktop/shortcuts";

const press = (key: string, mods: Partial<KeyboardEvent> = {}) => ({
  key,
  code: /^\d$/.test(key) ? `Digit${key}` : "",
  repeat: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

describe("shellShortcut", () => {
  it("maps the plan 10 keys", () => {
    const ctrl = { ctrlKey: true };
    expect(shellShortcut(press("1", ctrl), true)).toEqual({
      type: "go",
      href: "/home",
    });
    expect(shellShortcut(press("4", ctrl), true)).toEqual({
      type: "go",
      href: "/discover",
    });
    expect(shellShortcut(press(",", ctrl), true)).toEqual({
      type: "go",
      href: "/settings",
    });
    expect(shellShortcut(press("B", ctrl), true)).toEqual({ type: "sidebar" });
    expect(shellShortcut(press("r", ctrl), false)).toEqual({ type: "reload" });
    expect(shellShortcut(press("ArrowLeft", { altKey: true }), false)).toEqual({
      type: "back",
    });
    expect(shellShortcut(press("ArrowRight", { altKey: true }), false)).toEqual(
      { type: "forward" },
    );
    expect(shellShortcut(press("F11"), false)).toEqual({ type: "fullscreen" });
  });

  it("reads section digits by physical key and ignores held toggles", () => {
    // AZERTY: Ctrl+1 reports key "&" on the Digit1 key.
    expect(
      shellShortcut(press("&", { ctrlKey: true, code: "Digit1" }), true),
    ).toEqual({ type: "go", href: "/home" });
    for (const key of ["b", "r", "1"])
      expect(
        shellShortcut(press(key, { ctrlKey: true, repeat: true }), true),
        key,
      ).toBeNull();
  });

  it("leaves plain typing, other combos and guest-only gaps alone", () => {
    for (const keys of [
      press("1"),
      press("b"),
      press("ArrowLeft"),
      press("5", { ctrlKey: true }),
      press("k", { ctrlKey: true }),
      press("z", { ctrlKey: true }),
      press("1", { ctrlKey: true, shiftKey: true }),
      press("ArrowLeft", { altKey: true, ctrlKey: true }),
    ]) {
      expect(shellShortcut(keys, true), keys.key).toBeNull();
    }
    expect(shellShortcut(press("1", { ctrlKey: true }), false)).toBeNull();
    expect(shellShortcut(press("b", { ctrlKey: true }), false)).toBeNull();
  });
});
