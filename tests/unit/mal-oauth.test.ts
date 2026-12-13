import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { verifierFor } from "@/server/mal/cookie";
import { authorizeUrl, exchangeCode } from "@/server/providers/mal/oauth";

const APP = {
  clientId: "client-123",
  clientSecret: "shh",
  redirectUri: "http://localhost:3000/api/mal/callback",
};

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "postgres://app:app@localhost:5432/x");
  vi.stubEnv("MAL_CLIENT_ID", APP.clientId);
  vi.stubEnv("MAL_CLIENT_SECRET", "");
  vi.stubEnv("MAL_REDIRECT_URI", APP.redirectUri);
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("MAL OAuth (PKCE plain, docs/plan/03)", () => {
  it("the authorize URL sends the verifier as a plain challenge, with state and redirect", () => {
    const url = new URL(authorizeUrl(APP, "st4te", "v".repeat(43)));
    expect(url.origin + url.pathname).toBe(
      "https://myanimelist.net/v1/oauth2/authorize",
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: "code",
      client_id: APP.clientId,
      redirect_uri: APP.redirectUri,
      state: "st4te",
      code_challenge: "v".repeat(43),
      code_challenge_method: "plain",
    });
  });

  it("a link request gets a fresh 43–128 char unreserved verifier and state each time", async () => {
    const { newLinkRequest } = await import("@/server/mal/link");
    const a = newLinkRequest();
    const b = newLinkRequest();
    expect(a.verifier).toMatch(/^[A-Za-z0-9\-._~]{43,128}$/);
    expect(a.state).not.toBe(b.state);
    expect(a.verifier).not.toBe(b.verifier);
    expect(new URL(a.url).searchParams.get("code_challenge")).toBe(a.verifier);
  });

  it("the callback trusts the cookie only for the state MAL sent back", () => {
    const cookie = JSON.stringify({ state: "abc", verifier: "ver" });
    expect(verifierFor(cookie, "abc")).toBe("ver");
    expect(verifierFor(cookie, "abd")).toBeNull();
    expect(verifierFor(cookie, "abcd")).toBeNull();
    expect(verifierFor(undefined, "abc")).toBeNull();
    expect(verifierFor("not json", "abc")).toBeNull();
  });

  it("the code exchange posts the verifier and the secret, and reads MAL's token answer", async () => {
    const fetchMock = vi.fn((_url: string, init: RequestInit) => {
      const body = new URLSearchParams(init.body as URLSearchParams);
      expect(Object.fromEntries(body)).toEqual({
        client_id: APP.clientId,
        client_secret: "shh",
        grant_type: "authorization_code",
        code: "the-code",
        redirect_uri: APP.redirectUri,
        code_verifier: "the-verifier",
      });
      return Promise.resolve(
        Response.json({
          token_type: "Bearer",
          expires_in: 2678400,
          access_token: "A",
          refresh_token: "R",
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const tokens = await exchangeCode(APP, "the-code", "the-verifier");
    expect(tokens).toMatchObject({ accessToken: "A", refreshToken: "R" });
    expect(tokens.expiresAt.getTime()).toBeGreaterThan(
      Date.now() + 30 * 86_400_000,
    );
  });
});
