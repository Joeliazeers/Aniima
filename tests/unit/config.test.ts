import { describe, expect, it } from "vitest";
import { config } from "@/config";

const sum = (weights: Record<string, number>) =>
  Object.values(weights).reduce((a, b) => a + b, 0);

describe("recommendation weights (docs/plan/05-recommendations.md)", () => {
  it("final score weights sum to 1", () => {
    expect(sum(config.recs.weights.final)).toBeCloseTo(1);
  });
});
