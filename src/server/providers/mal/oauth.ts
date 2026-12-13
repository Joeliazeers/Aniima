import { z } from "zod";
import { ProviderHttpError } from "../fetch";
import { MAL_API, malSend } from "./client";

// MAL OAuth2 with PKCE `plain` (docs/plan/03, "Linking"). Payloads are parsed here and nowhere else.

const OAUTH = "https://myanimelist.net/v1/oauth2";
const MS_PER_SECOND = 1000;

export interface MalApp {
  clientId: string;
  clientSecret: string | undefined;
  redirectUri: string;
}

export interface MalTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
}

const tokenResponse = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().int().positive(),
});

const meResponse = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
});

/** MAL only supports `plain`, so the challenge is the verifier itself. */
export function authorizeUrl(app: MalApp, state: string, verifier: string) {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: app.clientId,
    redirect_uri: app.redirectUri,
    state,
    code_challenge: verifier,
    code_challenge_method: "plain",
  });
  return `${OAUTH}/authorize?${params.toString()}`;
}

async function tokenRequest(app: MalApp, grant: Record<string, string>) {
  const body = new URLSearchParams({ client_id: app.clientId, ...grant });
  if (app.clientSecret) body.set("client_secret", app.clientSecret);
  const response = await malSend(`${OAUTH}/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  // The error body names the problem (invalid_grant…) and never holds a token; a success body is never logged.
  if (!response.ok)
    throw new ProviderHttpError(
      response.status,
      `MAL token HTTP ${String(response.status)}: ${(await response.text()).slice(0, 200)}`,
    );
  const parsed = tokenResponse.parse(await response.json());
  return {
    accessToken: parsed.access_token,
    refreshToken: parsed.refresh_token,
    expiresAt: new Date(Date.now() + parsed.expires_in * MS_PER_SECOND),
  } satisfies MalTokens;
}

export const exchangeCode = (app: MalApp, code: string, verifier: string) =>
  tokenRequest(app, {
    grant_type: "authorization_code",
    code,
    redirect_uri: app.redirectUri,
    code_verifier: verifier,
  });

export const refreshTokens = (app: MalApp, refreshToken: string) =>
  tokenRequest(app, {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });

/** The linked MAL account: its numeric id and username. */
export async function fetchMalMe(accessToken: string) {
  const response = await malSend(`${MAL_API}/users/@me`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok)
    throw new ProviderHttpError(
      response.status,
      `MAL @me HTTP ${String(response.status)}`,
    );
  return meResponse.parse(await response.json());
}
