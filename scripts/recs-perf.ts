import { closeDb } from "@/server/db/client";
import { findProfileUser } from "@/server/profile/repo";
import {
  buildNewPicks,
  buildRewatchPicks,
  getRecPreferences,
  type RecKind,
} from "@/server/recs/service";

// Dev only, read only: times one section's generate on the seeded dev DB (docs/plan/05 Tests: p95 < 300 ms).
// pnpm perf:recs [runs]
const RUNS = Number(process.argv[2] ?? 20);
const CASES: [string, RecKind, "new" | "rewatch"][] = [
  ["demo_watcher", "anime", "new"],
  ["demo_reader", "manga", "new"],
  ["demo_newcomer", "anime", "new"],
  ["demo_watcher", "anime", "rewatch"],
  ["demo_reader", "manga", "rewatch"],
];
const P95 = 0.95;

for (const [username, kind, type] of CASES) {
  const user = await findProfileUser(username);
  if (!user) throw new Error(`${username} missing: run pnpm seed:dev`);
  const prefs = await getRecPreferences(user.id);
  const times: number[] = [];
  let picks: Awaited<ReturnType<typeof buildNewPicks>> = [];
  for (let seed = 1; seed <= RUNS; seed++) {
    const start = performance.now();
    picks =
      type === "new"
        ? await buildNewPicks(user.id, kind, { seed, now: new Date(), prefs })
        : await buildRewatchPicks(user.id, kind, {
            seed,
            now: new Date(),
            prefs,
          });
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  const at = (q: number) =>
    times[Math.min(times.length - 1, Math.floor(q * times.length))] ?? 0;
  console.log(
    `${username} ${kind} ${type}: p50 ${at(0.5).toFixed(0)} ms, p95 ${at(P95).toFixed(0)} ms, max ${at(1).toFixed(0)} ms over ${String(RUNS)} runs`,
  );
  for (const p of picks)
    console.log(
      `  ${String(p.mediaId)} ${p.score.toFixed(3)} ${JSON.stringify(p.reasons)}`,
    );
}
await closeDb();
