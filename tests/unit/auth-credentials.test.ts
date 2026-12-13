import { describe, expect, it } from "vitest";
import { registerSchema, signUpBody } from "@/server/auth/credentials";

const ok = { username: "Frieren_1", password: "lantern-violet-42" };

describe("registerSchema", () => {
  it("lowercases and trims the username, drops an empty display name", () => {
    expect(
      registerSchema.parse({
        ...ok,
        username: " Frieren_1 ",
        displayName: "  ",
      }),
    ).toEqual({ username: "frieren_1", password: ok.password });
  });

  it.each([
    ["too short", { username: "ab" }],
    ["too long", { username: "a".repeat(21) }],
    ["a dot", { username: "fri.eren" }],
    ["reserved, any case", { username: "Admin" }],
    ["a short password", { password: "short-pw" }],
    ["a common password, any case", { password: "QwertyUiop" }],
    ["an unknown key", { role: "admin" }],
  ])("refuses %s", (_, override) => {
    expect(registerSchema.safeParse({ ...ok, ...override }).success).toBe(
      false,
    );
  });
});

describe("signUpBody", () => {
  it("fills Better Auth's name and the synthetic email", () => {
    expect(signUpBody({ username: "frieren", password: "p" })).toEqual({
      username: "frieren",
      password: "p",
      name: "frieren",
      email: "frieren@users.invalid",
    });
    expect(
      signUpBody({ username: "frieren", password: "p", displayName: "Frieren" })
        .name,
    ).toBe("Frieren");
  });
});
