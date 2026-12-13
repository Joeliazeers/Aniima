import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as health } from "@/app/api/health/route";
import { readReleaseFile } from "@/server/desktop/service";
import { checkHealth } from "@/server/health/service";

vi.mock("@/server/health/service", () => ({ checkHealth: vi.fn() }));

afterEach(() => vi.unstubAllEnvs());

describe("readReleaseFile", () => {
  it("serves the allowed names from the release directory only", async () => {
    const dir = await mkdtemp(join(tmpdir(), "release-"));
    await writeFile(join(dir, "latest.json"), "{}");
    await writeFile(join(dir, "aniima_0.1.0_x64-setup.exe"), "MZ");
    await writeFile(join(dir, "secret.txt"), "no");
    vi.stubEnv("DESKTOP_RELEASE_DIR", dir);
    expect(await readReleaseFile("latest.json")).toMatchObject({
      type: "application/json",
    });
    expect(await readReleaseFile("aniima_0.1.0_x64-setup.exe")).not.toBeNull();
    for (const bad of [
      "secret.txt",
      "..%2Fsecret.txt",
      "../latest.json",
      "aniima_0.2.0_x64-setup.exe", // allowed name, file missing
    ])
      expect(await readReleaseFile(bad), bad).toBeNull();
  });

  it("serves nothing where no directory is mounted", async () => {
    vi.stubEnv("DESKTOP_RELEASE_DIR", "");
    expect(await readReleaseFile("latest.json")).toBeNull();
  });
});

describe("/api/health CORS", () => {
  const call = (origin?: string) =>
    health(
      new Request("http://x/api/health", {
        headers: origin ? { origin } : {},
      }),
    );

  it("lets the shell read the status, ok or not, and nobody else", async () => {
    vi.mocked(checkHealth).mockResolvedValue({ ok: false, serving: false });
    const down = await call("http://tauri.localhost");
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({ status: "unavailable" });
    expect(down.headers.get("access-control-allow-origin")).toBe(
      "http://tauri.localhost",
    );
    expect(
      (await call("https://evil.example")).headers.get(
        "access-control-allow-origin",
      ),
    ).toBeNull();
    expect((await call()).headers.get("vary")).toBe("Origin");
  });

  it("a stalled worker is 503 for the monitor but 'degraded', which the shell still opens", async () => {
    vi.mocked(checkHealth).mockResolvedValue({ ok: false, serving: true });
    const degraded = await call("http://tauri.localhost");
    expect(degraded.status).toBe(503);
    expect(await degraded.json()).toEqual({ status: "degraded" });
  });
});
