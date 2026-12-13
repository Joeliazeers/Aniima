import Link from "next/link";
import { CheckIcon, LockIcon } from "@/components/ui/icons";
import type { usersTable } from "@/server/admin/users/service";
import { adminTime, TABLE, TABLE_PANEL, TD, TH } from "./admin-shell";
import { UserActions } from "./user-actions";

// Admin → Users (DESIGN.md "Admin"): a table from 768px, two-line rows below it.

type Row = Awaited<ReturnType<typeof usersTable>>["rows"][number];

function State({ row }: { row: Row }) {
  return row.disabledAt ? (
    <span className="text-danger inline-flex items-center gap-1.5">
      <LockIcon className="size-3.5" /> Disabled
    </span>
  ) : (
    <span className="text-ink-muted inline-flex items-center gap-1.5">
      <CheckIcon className="size-3.5" /> Active
    </span>
  );
}

const actions = (row: Row, adminId: string) => (
  <UserActions
    id={row.id}
    username={row.username}
    disabled={row.disabledAt !== null}
    self={row.id === adminId}
  />
);
const name = (row: Row) => (
  <Link href={`/u/${row.username}`} className="font-medium hover:underline">
    @{row.username}
  </Link>
);

export function UsersTable({
  rows,
  adminId,
}: {
  rows: Row[];
  adminId: string;
}) {
  if (!rows.length)
    return <p className="text-ink-subtle text-sm">No users match.</p>;
  return (
    <>
      <div className={`${TABLE_PANEL} hidden md:block`} tabIndex={0}>
        <table className={TABLE}>
          <thead>
            <tr>
              <th className={TH}>Username</th>
              <th className={TH}>Display name</th>
              <th className={TH}>Role</th>
              <th className={TH}>Joined</th>
              <th className={`${TH} text-right`}>Entries</th>
              <th className={TH}>State</th>
              <th className={TH}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className={TD}>{name(r)}</td>
                <td className={`${TD} max-w-48 truncate`}>{r.name}</td>
                <td className={TD}>{r.role === "admin" ? "Admin" : "User"}</td>
                <td className={`${TD} text-ink-muted`}>
                  {adminTime.format(r.createdAt)}
                </td>
                <td className={`${TD} text-right`}>
                  {r.entries.toLocaleString("en-US")}
                </td>
                <td className={TD}>
                  <State row={r} />
                </td>
                <td className={`${TD} py-0`}>{actions(r, adminId)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="bg-surface-1 border-hairline divide-hairline divide-y rounded-lg border md:hidden">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-3 py-2 text-sm">
            <div className="min-w-0 flex-1">
              <p className="truncate">
                {name(r)}{" "}
                {r.name !== r.username && (
                  <span className="text-ink-muted">{r.name}</span>
                )}
              </p>
              <p className="text-ink-muted mt-0.5 flex flex-wrap gap-x-2 text-xs tabular-nums">
                <State row={r} />
                <span>{r.role === "admin" ? "Admin" : "User"}</span>
                <span>
                  {r.entries.toLocaleString("en-US")}{" "}
                  {r.entries === 1 ? "entry" : "entries"}
                </span>
              </p>
            </div>
            {actions(r, adminId)}
          </li>
        ))}
      </ul>
    </>
  );
}
