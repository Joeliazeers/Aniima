import { describe, expect, it } from "vitest";
import { nextIndex } from "@/components/ui/roving";

describe("nextIndex", () => {
  it("moves with arrows and wraps", () => {
    expect(nextIndex("ArrowRight", 0, 3)).toBe(1);
    expect(nextIndex("ArrowRight", 2, 3)).toBe(0);
    expect(nextIndex("ArrowLeft", 0, 3)).toBe(2);
  });
  it("jumps with Home and End", () => {
    expect(nextIndex("Home", 2, 4)).toBe(0);
    expect(nextIndex("End", 0, 4)).toBe(3);
  });
  it("ignores other keys", () => {
    expect(nextIndex("a", 0, 3)).toBeNull();
  });
});
