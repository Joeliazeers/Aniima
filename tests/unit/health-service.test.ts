import { describe, expect, it, vi } from "vitest";
import { pingDb, queueStalled } from "@/server/health/repo";
import { checkHealth } from "@/server/health/service";

vi.mock("@/server/health/repo", () => ({
  pingDb: vi.fn(),
  queueStalled: vi.fn(),
}));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }));

describe("checkHealth", () => {
  it("is ok when the database answers and no job is overdue", async () => {
    vi.mocked(pingDb).mockResolvedValueOnce();
    vi.mocked(queueStalled).mockResolvedValueOnce(false);
    await expect(checkHealth()).resolves.toEqual({ ok: true, serving: true });
  });

  it("is not ok, and does not throw, when the database is down", async () => {
    vi.mocked(pingDb).mockRejectedValueOnce(new Error("ECONNREFUSED"));
    await expect(checkHealth()).resolves.toEqual({ ok: false, serving: false });
  });

  it("is not ok when a job is overdue (the worker is down)", async () => {
    vi.mocked(pingDb).mockResolvedValueOnce();
    vi.mocked(queueStalled).mockResolvedValueOnce(true);
    await expect(checkHealth()).resolves.toEqual({ ok: false, serving: true });
  });

  it("is not ok, and does not throw, when the lag query fails", async () => {
    vi.mocked(pingDb).mockResolvedValueOnce();
    vi.mocked(queueStalled).mockRejectedValueOnce(new Error("timeout"));
    await expect(checkHealth()).resolves.toEqual({ ok: false, serving: true });
  });
});
