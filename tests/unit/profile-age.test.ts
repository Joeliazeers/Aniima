import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
const { ageOn, validBirthdate } = await import("@/server/profile/service");

describe("ageOn", () => {
  it("counts whole years: not yet on the birthday, on it, and after it", () => {
    expect(ageOn("2000-10-16", "2026-10-15")).toBe(25);
    expect(ageOn("2000-10-16", "2026-10-16")).toBe(26);
    expect(ageOn("2000-10-16", "2027-01-01")).toBe(26);
    expect(ageOn("2000-02-29", "2026-02-28")).toBe(25);
  });
});

describe("validBirthdate", () => {
  it("accepts a real past day or null, and refuses the future, fake days and ancient years", () => {
    const today = "2026-10-15";
    expect(validBirthdate(null, today)).toBe(true);
    expect(validBirthdate("2000-02-29", today)).toBe(true);
    expect(validBirthdate("2026-10-15", today)).toBe(true);
    expect(validBirthdate("2026-10-16", today)).toBe(false);
    expect(validBirthdate("2001-02-29", today)).toBe(false);
    expect(validBirthdate("1899-12-31", today)).toBe(false);
  });
});
