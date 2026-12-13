import { z } from "zod";
import { config } from "@/config";
import { createRateLimiter } from "@/lib/rate-limiter";
import { logger } from "@/lib/logger";
import type { NormalizedMedia, ProviderAdapter } from "./types";

// Outbound side of the providers (worker only, docs/plan/01): every request goes through the provider's limiter.

const CLIENT_ERROR = 400;
const SERVER_ERROR = 500;
const REQUEST_TIMEOUT = 408;
const TOO_MANY_REQUESTS = 429;

/** A provider's non-OK answer, after the limiter's retries. */
export class ProviderHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ProviderHttpError";
  }
}

/**
 * 03: a 4xx other than 408/429 blames the requested ID, not the provider. Anything else (429, 5xx,
 * timeouts, network, an unreadable body) is an outage.
 */
export const isBadIdError = (err: unknown): err is ProviderHttpError =>
  err instanceof ProviderHttpError &&
  err.status >= CLIENT_ERROR &&
  err.status < SERVER_ERROR &&
  err.status !== REQUEST_TIMEOUT &&
  err.status !== TOO_MANY_REQUESTS;

/** What a provider call hands the importer: the records that parsed, and how many did not. */
export interface ProviderBatch {
  records: NormalizedMedia[];
  failed: number;
}

/**
 * fetch() behind one lazily created limiter per provider (so importing never reads env), with a
 * timeout per attempt. Retries and the shared cooldown live in the limiter.
 */
export function providerClient(
  options: () => { requestsPerMinute: number; retryStatuses: number[] },
) {
  let limiter: ReturnType<typeof createRateLimiter> | undefined;
  return (url: string, init: RequestInit = {}) => {
    limiter ??= createRateLimiter({
      burst: config.catalog.providerBurst,
      maxRetries: config.catalog.providerMaxRetries,
      backoffBaseMs: config.catalog.providerBackoffBaseMs,
      ...options(),
    });
    return limiter.request(() =>
      fetch(url, {
        ...init,
        signal: AbortSignal.timeout(config.catalog.providerTimeoutMs),
      }),
    );
  };
}

/** Parses and normalizes each item on its own: one malformed title is counted, not fatal. */
export function normalizeItems<Raw>(
  adapter: ProviderAdapter<Raw>,
  items: unknown[],
): ProviderBatch {
  const records: NormalizedMedia[] = [];
  let failed = 0;
  for (const item of items) {
    try {
      records.push(adapter.normalize(adapter.parse(item)));
    } catch (err) {
      failed++;
      const id = (item as { id?: unknown } | null)?.id;
      // A ZodError's JSON is huge; its readable form is enough. pino serializes only `err`.
      const detail =
        err instanceof z.ZodError ? { issues: z.prettifyError(err) } : { err };
      logger.warn(
        { provider: adapter.provider, id, ...detail },
        "provider item rejected",
      );
    }
  }
  return { records, failed };
}
