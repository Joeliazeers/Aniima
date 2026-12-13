import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { config } from "@/config";
import { desktopReleaseDir } from "@/lib/env";

export type ReleaseFile = { body: Buffer; type: string };

const TYPES = [
  [".json", "application/json"],
  [".sig", "text/plain; charset=utf-8"],
  [".exe", "application/vnd.microsoft.portable-executable"],
] as const;

/**
 * One release file for the desktop updater, or null (no directory mounted, name not allowed, file missing).
 * The name must match config.desktop.releaseFile, so it can never contain a path separator.
 * shortcut: whole file in memory (a ~10 MB installer), stream it if the installer ever grows past ~100 MB.
 */
export async function readReleaseFile(name: string): Promise<ReleaseFile | null> {
  const dir = desktopReleaseDir();
  if (!dir || !config.desktop.releaseFile.test(name)) return null;
  try {
    const type = TYPES.find(([ext]) => name.endsWith(ext))?.[1];
    return type ? { body: await readFile(join(dir, name)), type } : null;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}
