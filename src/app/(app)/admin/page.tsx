import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/admin-shell";
import { Dashboard } from "@/components/admin/dashboard";
import { dashboard } from "@/server/admin/service";
import { requireAdmin } from "@/server/auth/guards";

export const metadata: Metadata = { title: "Admin · aniima" };

// Blocks on the session instead of streaming a shell, so a guest gets a real 307 and a non-admin a real 404.
export const instant = false;

export default async function AdminPage() {
  await requireAdmin();
  return (
    <AdminShell>
      <Dashboard {...await dashboard()} />
    </AdminShell>
  );
}
