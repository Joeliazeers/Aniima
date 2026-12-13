import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { AdminShell, PAGE_LINK } from "@/components/admin/admin-shell";
import { UsersTable } from "@/components/admin/users-table";
import { TextField } from "@/components/ui/text-field";
import { usersTable } from "@/server/admin/users/service";
import { requireAdmin } from "@/server/auth/guards";

export const metadata: Metadata = { title: "Users · Admin · aniima" };

export const instant = false;

// `after` = "<ISO created_at>~<id>" of the last row shown. Invalid values are dropped, never a 400.
const params = z.object({
  q: z.string().trim().max(20).optional().catch(undefined),
  after: z
    .string()
    .regex(/^[^~]+~.+$/)
    .transform((v) => {
      const [at = "", ...id] = v.split("~");
      return { createdAt: new Date(at), id: id.join("~") };
    })
    .refine((c) => !Number.isNaN(c.createdAt.getTime()))
    .optional()
    .catch(undefined),
});

export default async function UsersPage({
  searchParams,
}: PageProps<"/admin/users">) {
  const admin = await requireAdmin();
  const query = params.parse(await searchParams);
  const page = await usersTable({
    q: query.q || undefined,
    after: query.after,
  });
  const next = page.next
    ? new URLSearchParams({
        ...(query.q ? { q: query.q } : {}),
        after: `${page.next.createdAt.toISOString()}~${page.next.id}`,
      })
    : null;
  return (
    <AdminShell>
      <div className="grid gap-6">
        <h2 className="text-lg font-semibold tracking-tight">Users</h2>
        <form
          method="get"
          role="search"
          aria-label="Find a user"
          className="flex max-w-xl items-end gap-3"
        >
          <div className="flex-1">
            <TextField
              label="Username starts with"
              name="q"
              type="search"
              defaultValue={query.q}
            />
          </div>
          <button type="submit" className={PAGE_LINK}>
            Find
          </button>
        </form>
        <UsersTable rows={page.rows} adminId={admin.id} />
        {next && (
          <nav aria-label="Pagination">
            <Link
              href={`/admin/users?${next.toString()}`}
              rel="next"
              className={PAGE_LINK}
            >
              Next page
            </Link>
          </nav>
        )}
      </div>
    </AdminShell>
  );
}
