import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRateLimiter } from "@/lib/rate-limiter";

const T0 = Date.UTC(2026, 9, 13);
const base = {
  requestsPerMinute: 60,
  burst: 1,
  maxRetries: 5,
  retryStatuses: [429],
  backoffBaseMs: 1000,
};

/** A fake provider: answers with the given responses in order and records when each call arrived (ms since T0). */
function provider(...responses: (() => Response)[]) {
  const calls: number[] = [];
  const send = () => {
    calls.push(Date.now() - T0);
    const next = responses.shift() ?? (() => new Response("ok"));
    return Promise.resolve(next());
  };
  return { send, calls };
}
const status =
  (code: number, headers: Record<string, string> = {}) =>
  () =>
    new Response(null, { status: code, headers });

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  vi.spyOn(Math, "random").mockReturnValue(0.5);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function settle<T>(promise: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync();
  return promise;
}

describe("createRateLimiter", () => {
  it("lets a burst through, then spaces requests at the configured rate", async () => {
    const limiter = createRateLimiter({ ...base, burst: 2 });
    const { send, calls } = provider();
    await settle(Promise.all([1, 2, 3, 4].map(() => limiter.request(send))));
    expect(calls).toEqual([0, 0, 1000, 2000]);
  });

  it("returns non-retryable responses immediately", async () => {
    const limiter = createRateLimiter(base);
    const { send, calls } = provider(status(404));
    const response = await settle(limiter.request(send));
    expect(response.status).toBe(404);
    expect(calls).toEqual([0]);
  });

  it("honours Retry-After seconds with a cooldown shared by every caller", async () => {
    const limiter = createRateLimiter({ ...base, burst: 2 });
    const { send, calls } = provider(status(429, { "retry-after": "30" }));
    const first = limiter.request(send);
    await vi.advanceTimersByTimeAsync(1000);
    // A second caller arriving inside the window waits it out too, though it never saw the 429.
    const second = limiter.request(send);
    const results = await settle(Promise.all([first, second]));
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(calls).toEqual([0, 30_000, 30_000]);
  });

  it("honours Retry-After as an HTTP date", async () => {
    const limiter = createRateLimiter(base);
    const at = new Date(T0 + 12_000).toUTCString();
    const { send, calls } = provider(status(429, { "retry-after": at }));
    await settle(limiter.request(send));
    expect(calls).toEqual([0, 12_000]);
  });

  it("honours X-RateLimit-Reset (unix seconds) when Retry-After is absent", async () => {
    const limiter = createRateLimiter(base);
    const reset = String((T0 + 45_000) / 1000);
    const { send, calls } = provider(
      status(429, { "x-ratelimit-reset": reset }),
    );
    await settle(limiter.request(send));
    expect(calls).toEqual([0, 45_000]);
  });

  it("backs off exponentially with jitter on 5xx and extra retry statuses", async () => {
    // Fast bucket, so only the backoff shapes the timing.
    const limiter = createRateLimiter({
      ...base,
      requestsPerMinute: 6000,
      retryStatuses: [429, 403],
    });
    const { send, calls } = provider(status(503), status(403), status(500));
    const response = await settle(limiter.request(send));
    expect(response.status).toBe(200);
    // Math.random = 0.5 → 0.75 × base × 2^attempt.
    expect(calls).toEqual([0, 750, 750 + 1500, 750 + 1500 + 3000]);
  });

  it("gives up after maxRetries and returns the last response", async () => {
    const limiter = createRateLimiter({ ...base, maxRetries: 2 });
    const { send, calls } = provider(status(500), status(500), status(502));
    const response = await settle(limiter.request(send));
    expect(response.status).toBe(502);
    expect(calls).toHaveLength(3);
  });

  it("retries network errors, then rethrows the last one", async () => {
    const limiter = createRateLimiter({ ...base, maxRetries: 1 });
    const send = vi.fn(() => Promise.reject(new Error("ECONNRESET")));
    const result = limiter.request(send).catch((error: unknown) => error);
    await vi.runAllTimersAsync();
    await expect(result).resolves.toEqual(new Error("ECONNRESET"));
    expect(send).toHaveBeenCalledTimes(2);
  });
});
