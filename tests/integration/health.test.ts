import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { checkHealth } from "@/server/health/service";

describe("database (integration)", () => {
  it("health check reaches the real database", async () => {
    await expect(checkHealth()).resolves.toEqual({ ok: true, serving: true });
  });

  it("migrations created every enum from 02-database.md", async () => {
    const rows = await db().execute<{ typname: string }>(
      sql`select typname from pg_type where typtype = 'e' order by typname`,
    );
    expect(rows.map((r) => r.typname)).toEqual([
      "audit_action",
      "audit_entity",
      "genre_group",
      "job_kind",
      "job_state",
      "list_status",
      "list_view",
      "media_format",
      "media_kind",
      "org_role",
      "person_role",
      "provider",
      "rec_feedback_kind",
      "rec_section",
      "relation_type",
      "release_status",
      "season",
      "user_role",
      "visibility",
    ]);
  });
});
