import { config } from "@/config";
import { logger } from "@/lib/logger";
import * as repo from "./repo";

// Apart from service.ts: that imports next/cache (via browse-service), which the worker bundle can't load.
/** Worker job: keep the newest `keepBatches` batches per user and section (02). */
export async function pruneRecBatches(): Promise<number> {
  const pruned = await repo.pruneBatches(config.recs.keepBatches);
  logger.info({ pruned }, "rec batches pruned");
  return pruned;
}
