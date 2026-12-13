import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import type { ReadableStream } from "node:stream/web";
import { createZstdDecompress } from "node:zlib";
import { config } from "@/config";
import { logger } from "@/lib/logger";
import { normalizeItems, type ProviderBatch, providerClient } from "../fetch";
import { offlineDbAdapter } from "./normalize";

// manami-project/anime-offline-database: the repo was archived on 2026-07-04, so its last
// release is pinned (docs/plan/03, source matrix).
const RELEASE_URL =
  "https://github.com/manami-project/anime-offline-database/releases/download/2026-27/anime-offline-database.jsonl.zst";
const REQUESTS_PER_MINUTE = 1;

const send = providerClient(() => ({
  requestsPerMinute: REQUESTS_PER_MINUTE,
  retryStatuses: [],
}));

/** Downloads the release and streams it as normalized batches of config.catalog.upsertBatchSize. */
export async function* offlineDbBatches(): AsyncGenerator<ProviderBatch> {
  const response = await send(RELEASE_URL);
  if (!response.ok || !response.body)
    throw new Error(`offline-DB download: HTTP ${String(response.status)}`);
  const lines = createInterface({
    input: Readable.fromWeb(response.body as ReadableStream).pipe(
      createZstdDecompress(),
    ),
    crlfDelay: Infinity,
  });

  let header = true;
  let items: unknown[] = [];
  let notJson = 0;
  const flush = () => {
    const batch = normalizeItems(offlineDbAdapter, items);
    batch.failed += notJson;
    items = [];
    notJson = 0;
    return batch;
  };
  for await (const line of lines) {
    if (header) {
      header = false; // line 1 is the licence header, not a record
      continue;
    }
    if (!line.trim()) continue;
    try {
      items.push(JSON.parse(line));
    } catch (err) {
      notJson++;
      logger.warn(
        { provider: "offline_db", err },
        "offline-DB line is not JSON",
      );
    }
    if (items.length === config.catalog.upsertBatchSize) yield flush();
  }
  if (items.length || notJson) yield flush();
}
