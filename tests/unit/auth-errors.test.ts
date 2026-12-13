import { describe, expect, it } from "vitest";
import { authErrorsFrom } from "@/components/auth/auth-errors";

describe("authErrorsFrom", () => {
  it("turns a 429 into a form message with the wait", () => {
    expect(authErrorsFrom(429, null, "42")).toEqual({
      form: "Too many attempts. Try again in 42 seconds.",
      fields: {},
    });
    expect(authErrorsFrom(429, null, null).form).toBe(
      "Too many attempts. Try again in a moment.",
    );
    expect(authErrorsFrom(429, null, "3579").form).toBe(
      "Too many attempts. Try again in 60 minutes.",
    );
  });

  it("puts a sign-up hook error under its field", () => {
    expect(
      authErrorsFrom(
        400,
        { message: "That username is reserved.", field: "username" },
        null,
      ),
    ).toEqual({ fields: { username: "That username is reserved." } });
  });

  it("maps a taken username to the username field", () => {
    expect(
      authErrorsFrom(
        400,
        { code: "USERNAME_IS_ALREADY_TAKEN", message: "x" },
        null,
      ),
    ).toEqual({ fields: { username: "That username is taken. Try another." } });
  });

  it("shows anything else above the button, with a fallback text", () => {
    expect(
      authErrorsFrom(401, { message: "Invalid username or password" }, null),
    ).toEqual({ form: "Invalid username or password", fields: {} });
    expect(authErrorsFrom(500, null, null)).toEqual({
      form: "Something went wrong. Try again.",
      fields: {},
    });
  });
});
