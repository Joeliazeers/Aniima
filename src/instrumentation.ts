import { env } from "@/lib/env";

// Runs once at server boot: a bad environment fails here, not on the first request.
export function register() {
  env();
}
