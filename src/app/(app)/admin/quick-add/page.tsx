import type { Metadata } from "next";
import { AdminSection, AdminShell } from "@/components/admin/admin-shell";
import { QuickAddForm } from "@/components/admin/quick-add-form";
import { QuickAddResult } from "@/components/admin/quick-add-result";
import { quickAddView } from "@/server/admin/quick-add";
import { requireAdmin } from "@/server/auth/guards";

export const metadata: Metadata = { title: "Quick add · Admin · aniima" };

export const instant = false;

export default async function QuickAddPage() {
  const admin = await requireAdmin();
  const view = await quickAddView(admin.id);
  return (
    <AdminShell>
      <div className="grid gap-8">
        <AdminSection title="Quick add">
          <p className="text-ink-muted max-w-[70ch] text-sm">
            For new and upcoming titles: fetch one from AniList or MyAnimeList,
            check it, add it. The daily refresh keeps it current from then on.
          </p>
          <QuickAddForm last={view?.ref ?? null} />
        </AdminSection>
        {view && <QuickAddResult view={view} />}
      </div>
    </AdminShell>
  );
}
