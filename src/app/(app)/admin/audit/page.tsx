import type { Metadata } from "next";
import { z } from "zod";
import { AdminShell } from "@/components/admin/admin-shell";
import { AuditLog } from "@/components/admin/audit-log";
import { auditLogPage } from "@/server/admin/service";
import { requireAdmin } from "@/server/auth/guards";

export const metadata: Metadata = { title: "Audit log · Admin · aniima" };

export const instant = false;

// Invalid values are dropped, never a 400 (same as /browse).
const params = z.object({
  entity: z.enum(["media", "user", "job"]).optional().catch(undefined),
  before: z.coerce.number().int().positive().optional().catch(undefined),
});

export default async function AuditPage({
  searchParams,
}: PageProps<"/admin/audit">) {
  await requireAdmin();
  const query = params.parse(await searchParams);
  const page = await auditLogPage(query);
  return (
    <AdminShell>
      <AuditLog rows={page.rows} entity={query.entity} next={page.next} />
    </AdminShell>
  );
}
