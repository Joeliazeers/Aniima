// One limiter per provider (docs/plan/03-data-ingestion.md, "Rate limiting"). Every outbound provider call goes through one.

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;
const SERVER_ERROR = 500;

interface RateLimiterOptions {
  requestsPerMinute: number;
  /** Bucket size: how many requests may go out back-to-back after an idle period. */
  burst: number;
  maxRetries: number;
  /** Besides 5xx, the statuses that mean "back off and retry" (429; MAL also uses 403). */
  retryStatuses: readonly number[];
  backoffBaseMs: number;
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Retry-After (seconds or HTTP date), else X-RateLimit-Reset (unix seconds, AniList). */
function headerWaitMs(headers: Headers, now: number): number | undefined {
  const retryAfter = headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) return seconds * MS_PER_SECOND;
    const at = Date.parse(retryAfter);
    if (!Number.isNaN(at)) return at - now;
  }
  const reset = Number(headers.get("x-ratelimit-reset"));
  return reset ? reset * MS_PER_SECOND - now : undefined;
}

export function createRateLimiter(options: RateLimiterOptions) {
  const refillMs = MS_PER_MINUTE / options.requestsPerMinute;
  let tokens = options.burst;
  let refilledAt = Date.now();
  // In memory and shared by every caller of this provider: a restart inside a window is rare, and the next 429 restores it.
  let cooldownUntil = 0;

  async function takeToken() {
    for (;;) {
      const now = Date.now();
      if (now < cooldownUntil) {
        await sleep(cooldownUntil - now);
        continue;
      }
      tokens = Math.min(options.burst, tokens + (now - refilledAt) / refillMs);
      refilledAt = now;
      if (tokens >= 1) {
        tokens -= 1;
        return;
      }
      await sleep((1 - tokens) * refillMs);
    }
  }

  /** Exponential, with "equal jitter": half fixed, half random, so a retry never fires instantly. */
  function backoffMs(attempt: number) {
    const ceiling = options.backoffBaseMs * 2 ** attempt;
    return ceiling / 2 + (Math.random() * ceiling) / 2;
  }

  const shouldRetry = (status: number) =>
    status >= SERVER_ERROR || options.retryStatuses.includes(status);

  /**
   * Sends once a token is free. Retryable responses put the whole provider into a cooldown
   * (the server's reset time, else backoff). After maxRetries the last response is returned
   * (the caller marks the item failed); a network error after maxRetries is rethrown.
   */
  async function request(send: () => Promise<Response>): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      await takeToken();
      const last = attempt >= options.maxRetries;
      let response: Response;
      try {
        response = await send();
      } catch (error) {
        if (last) throw error;
        await sleep(backoffMs(attempt));
        continue;
      }
      if (!shouldRetry(response.status) || last) return response;
      const now = Date.now();
      const waitMs = headerWaitMs(response.headers, now) ?? backoffMs(attempt);
      cooldownUntil = Math.max(cooldownUntil, now + Math.max(0, waitMs));
    }
  }

  return { request };
}
