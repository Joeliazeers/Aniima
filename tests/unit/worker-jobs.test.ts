import { describe, expect, it } from "vitest";
import { USER_QUEUES } from "@/server/jobs/queue";
import { jobDefinition, jobNames, parseJobCommand } from "@/worker/jobs";

describe("parseJobCommand", () => {
  it("parses run and send with an optional --limit", () => {
    expect(parseJobCommand(["run", "recompute_bayes"])).toEqual({
      command: "run",
      name: "recompute_bayes",
      data: {},
    });
    expect(
      parseJobCommand(["send", "recompute_bayes", "--limit", "200"]),
    ).toEqual({
      command: "send",
      name: "recompute_bayes",
      data: { limit: 200 },
    });
  });

  it("rejects unknown commands, unknown jobs, extra arguments and bad limits", () => {
    expect(() => parseJobCommand([])).toThrow(/usage/);
    expect(() => parseJobCommand(["start", "recompute_bayes"])).toThrow(
      /usage/,
    );
    expect(() => parseJobCommand(["run", "anidb_titles"])).toThrow(/usage/);
    expect(() => parseJobCommand(["run", "toString"])).toThrow(/usage/);
    expect(() => parseJobCommand(["run", "recompute_bayes", "extra"])).toThrow(
      /usage/,
    );
    expect(() =>
      parseJobCommand(["run", "recompute_bayes", "--limit", "abc"]),
    ).toThrow();
    expect(() =>
      parseJobCommand(["run", "recompute_bayes", "--limit", "0"]),
    ).toThrow();
    expect(() =>
      parseJobCommand(["run", "recompute_bayes", "--bogus"]),
    ).toThrow();
  });
});

describe("USER_QUEUES", () => {
  it("lists exactly the perUser jobs, which the admin dashboard never retries", () => {
    expect(
      jobNames.filter((name) => jobDefinition(name).perUser).sort(),
    ).toEqual([...USER_QUEUES].sort());
  });
});
