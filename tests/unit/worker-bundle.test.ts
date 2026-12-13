import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { expect, it } from "vitest";

// The worker image runs plain Node: a Next import (next/cache via a "use cache" service) resolves
// under tsx and vitest but crash-loops the built worker (ERR_MODULE_NOT_FOUND, deploy fc731d8).
it("the worker bundle imports nothing from next", async () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts: Record<string, string>;
  };
  const script = pkg.scripts["worker:build"] ?? "";
  const result = await build({
    entryPoints: script.split(" ").filter((arg) => arg.endsWith(".ts")),
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
    write: false,
    outdir: "dist",
    metafile: true,
    logLevel: "silent",
  });
  const external = Object.values(result.metafile.inputs).flatMap((input) =>
    input.imports.filter((i) => i.external).map((i) => i.path),
  );
  expect(external.filter((path) => /^next(\/|$)/.test(path))).toEqual([]);
});
