import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { mergeMedia, promoteMedia } from "@/app/(app)/admin/actions";
import {
  AdminSection,
  AdminShell,
  PAGE_LINK,
} from "@/components/admin/admin-shell";
import { ToolForm } from "@/components/admin/tool-form";
import { requireAdmin } from "@/server/auth/guards";
import { customEntries } from "@/server/admin/tools/service";

export const metadata: Metadata = {
  title: "Custom entries · Admin · aniima",
};

export const instant = false;

const params = z.object({
  before: z.coerce.number().int().positive().optional().catch(undefined),
});

export default async function CustomPage({
  searchParams,
}: PageProps<"/admin/custom">) {
  await requireAdmin();
  const { before } = params.parse(await searchParams);
  const page = await customEntries(before);
  return (
    <AdminShell>
      <AdminSection title="Custom entries">
        <p className="text-ink-muted max-w-[70ch] text-sm">
          Private titles users made for their own lists. Promote one to the
          public catalog (their list entry stays), or link it to a title the
          catalog already has: the user&rsquo;s entry moves over and the custom
          title is deleted.
        </p>
        {page.rows.length === 0 ? (
          <p className="text-sm">No custom entries.</p>
        ) : (
          <ul className="grid max-w-3xl gap-4">
            {page.rows.map((card) => (
              <li
                key={card.id}
                className="bg-surface-1 border-hairline grid gap-3 rounded-lg border p-4"
              >
                <div>
                  <h3 className="text-base font-semibold tracking-tight">
                    {card.titleRomaji}
                  </h3>
                  <p className="text-ink-muted text-sm">
                    #{card.id} · {card.kind}
                    {card.format ? ` · ${card.format}` : ""} · by @
                    {card.owner ?? "?"}
                  </p>
                </div>
                <ToolForm
                  action={promoteMedia}
                  hidden={{ id: card.id }}
                  label="Promote to public"
                  confirm="Make this title public for everyone?"
                />
                <ToolForm
                  action={mergeMedia}
                  hidden={{ dropIds: card.id }}
                  label="Link to catalog title"
                  confirm="Move the user's entry to that title and delete this custom one?"
                >
                  <label className="flex items-center gap-2 text-sm">
                    Catalog title ID
                    <input
                      name="keepId"
                      inputMode="numeric"
                      pattern="[0-9]+"
                      required
                      className="bg-surface-1 border-border-control h-11 w-32 rounded-md border px-3"
                    />
                  </label>
                </ToolForm>
              </li>
            ))}
          </ul>
        )}
        {page.next !== undefined && (
          <Link
            href={`/admin/custom?before=${String(page.next)}`}
            rel="next"
            className={PAGE_LINK}
          >
            Older
          </Link>
        )}
      </AdminSection>
    </AdminShell>
  );
}
