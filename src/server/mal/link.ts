import { randomBytes } from "node:crypto";
import { config } from "@/config";
import { decrypt, encrypt } from "@/lib/crypto";
import { malEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { ProviderHttpError } from "@/server/providers/fetch";
import {
  authorizeUrl,
  exchangeCode,
  fetchMalMe,
  refreshTokens,
  type MalApp,
  type MalTokens,
} from "@/server/providers/mal/oauth";
import * as repo from "./repo";

// Linking a MAL account (docs/plan/03, "Linking"). Tokens are encrypted before they reach the repo and
// decrypted only inside withMalToken; nothing here returns or logs one.

const UNAUTHORIZED = 401;
const MS_PER_SECOND = 1000;

const app = (): MalApp => {
  const env = malEnv();
  return {
    clientId: env.MAL_CLIENT_ID,
    clientSecret: env.MAL_CLIENT_SECRET,
    redirectUri: env.MAL_REDIRECT_URI,
  };
};

/** The start of a link: a fresh state and verifier (kept in a cookie by the caller) and MAL's URL. */
export function newLinkRequest() {
  const state = randomBytes(config.mal.stateBytes).toString("base64url");
  const verifier = randomBytes(config.mal.verifierBytes).toString("base64url");
  return { state, verifier, url: authorizeUrl(app(), state, verifier) };
}

const sealTokens = (tokens: MalTokens) => {
  const key = malEnv().TOKEN_ENCRYPTION_KEY;
  return {
    accessTokenEnc: encrypt(tokens.accessToken, key),
    refreshTokenEnc: encrypt(tokens.refreshToken, key),
    expiresAt: tokens.expiresAt,
  };
};

export type LinkResult = { ok: true; malUsername: string } | { ok: false };

/** The callback's half: code -> tokens -> the MAL account -> stored, encrypted. */
export async function completeLink(
  userId: string,
  code: string,
  verifier: string,
): Promise<LinkResult> {
  try {
    const tokens = await exchangeCode(app(), code, verifier);
    const me = await fetchMalMe(tokens.accessToken);
    await repo.saveLink(userId, {
      malUserId: me.id,
      malUsername: me.name,
      ...sealTokens(tokens),
    });
    return { ok: true, malUsername: me.name };
  } catch (err) {
    // A ProviderHttpError carries MAL's error body (invalid_grant…), never a token.
    logger.warn({ userId, err }, "MAL link failed");
    return { ok: false };
  }
}

/** What the settings page may show: never a token. */
export async function getLinkStatus(userId: string) {
  const link = await repo.findLink(userId);
  return link
    ? {
        malUsername: link.malUsername,
        reauthRequired: link.reauthRequiredAt !== null,
        lastImportAt: link.lastImportAt,
        lastSyncAt: link.lastSyncAt,
      }
    : null;
}

export const unlink = (userId: string) => repo.deleteLink(userId);

/** The link is gone or its refresh failed: the user has to link again. */
export class MalReauthError extends Error {
  constructor() {
    super("MAL link needs re-authorisation");
    this.name = "MalReauthError";
  }
}

async function refresh(userId: string, refreshTokenEnc: Buffer) {
  try {
    const key = malEnv().TOKEN_ENCRYPTION_KEY;
    const tokens = await refreshTokens(app(), decrypt(refreshTokenEnc, key));
    await repo.saveTokens(userId, sealTokens(tokens));
    return tokens.accessToken;
  } catch (err) {
    logger.warn(
      { userId, err },
      "MAL token refresh failed: link needs re-auth",
    );
    await repo.markReauthRequired(userId);
    throw new MalReauthError();
  }
}

/**
 * Runs `call` with a valid access token (worker only): refreshes shortly before expiry, and once more
 * when MAL answers 401 (03, Linking step 5). A failed refresh marks the link and throws MalReauthError.
 */
export async function withMalToken<T>(
  userId: string,
  call: (accessToken: string) => Promise<T>,
): Promise<T> {
  const link = await repo.findLink(userId);
  if (!link || link.reauthRequiredAt) throw new MalReauthError();
  const marginMs = config.mal.tokenRefreshMarginSeconds * MS_PER_SECOND;
  const token =
    link.expiresAt.getTime() - Date.now() < marginMs
      ? await refresh(userId, link.refreshTokenEnc)
      : decrypt(link.accessTokenEnc, malEnv().TOKEN_ENCRYPTION_KEY);
  try {
    return await call(token);
  } catch (err) {
    if (!(err instanceof ProviderHttpError) || err.status !== UNAUTHORIZED)
      throw err;
    return call(await refresh(userId, link.refreshTokenEnc));
  }
}
