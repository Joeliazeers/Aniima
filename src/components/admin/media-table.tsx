import Image from "next/image";
import Link from "next/link";
import {
  FORMAT_LABEL,
  SEASON_LABEL,
  STATUS_LABEL,
} from "@/components/media/labels";
import type { mediaTable } from "@/server/admin/media/service";
import { adminTime, TABLE, TABLE_PANEL, TD, TH } from "./admin-shell";

// Admin → Media table (DESIGN.md "Admin"): a table from 768px, two-line rows below it.

type Row = Awaited<ReturnType<typeof mediaTable>>["rows"][number];

const when = (r: Row) =>
  r.season && r.seasonYear
    ? `${SEASON_LABEL[r.season] ?? r.season} ${String(r.seasonYear)}`
    : r.startYear
      ? String(r.startYear)
      : "—";
const count = (r: Row) =>
  r.kind === "anime"
    ? r.episodes == null
      ? "—"
      : `${String(r.episodes)} ep`
    : r.chapters == null
      ? "—"
      : `${String(r.chapters)} ch`;
const fmt = (r: Row) => (r.format ? (FORMAT_LABEL[r.format] ?? r.format) : "—");
const status = (r: Row) => (r.status ? STATUS_LABEL[r.status] : "No status");

function Thumb({ row }: { row: Row }) {
  return (
    <span
      className="bg-surface-2 relative block h-12 w-8 shrink-0 overflow-hidden rounded-xs"
      style={row.coverColor ? { backgroundColor: row.coverColor } : undefined}
    >
      {row.coverUrl && (
        <Image
          src={row.coverUrl}
          alt=""
          fill
          sizes="32px"
          className="object-cover"
        />
      )}
    </span>
  );
}

function Title({ row }: { row: Row }) {
  return (
    <Link href={`/admin/media/${String(row.id)}`} className="hover:underline">
      <span className="font-medium">{row.titleRomaji}</span>{" "}
      <span className="text-ink-subtle text-xs">#{row.id}</span>
      {row.visibility === "private" && (
        <span className="bg-surface-3 ml-2 rounded-xs px-1.5 py-0.5 text-xs">
          Custom
        </span>
      )}
    </Link>
  );
}

export function MediaTable({ rows }: { rows: Row[] }) {
  if (!rows.length)
    return <p className="text-ink-subtle text-sm">No titles match.</p>;
  return (
    <>
      <div className={`${TABLE_PANEL} hidden md:block`} tabIndex={0}>
        <table className={TABLE}>
          <thead>
            <tr>
              <th className={TH}>
                <span className="sr-only">Cover</span>
              </th>
              <th className={TH}>Title</th>
              <th className={TH}>Format</th>
              <th className={TH}>Status</th>
              <th className={TH}>Season / year</th>
              <th className={`${TH} text-right`}>Length</th>
              <th className={`${TH} text-right`}>Score</th>
              <th className={TH}>Updated</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-surface-2">
                <td className={`${TD} w-12 py-1.5`}>
                  <Thumb row={r} />
                </td>
                <td className={`${TD} max-w-96 truncate whitespace-normal`}>
                  <Title row={r} />
                </td>
                <td className={TD}>{fmt(r)}</td>
                <td className={TD}>{status(r)}</td>
                <td className={TD}>{when(r)}</td>
                <td className={`${TD} text-right`}>{count(r)}</td>
                <td className={`${TD} text-right`}>{r.scoreDisplay ?? "—"}</td>
                <td className={`${TD} text-ink-muted`}>
                  {adminTime.format(r.updatedAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="bg-surface-1 border-hairline divide-hairline divide-y rounded-lg border md:hidden">
        {rows.map((r) => (
          // The title link stretches over the whole card: a 17px line is too small to tap (WCAG 2.5.8).
          <li
            key={r.id}
            className="relative flex gap-3 px-3 py-2 text-sm [&_a]:after:absolute [&_a]:after:inset-0"
          >
            <Thumb row={r} />
            <div className="min-w-0">
              <Title row={r} />
              <p className="text-ink-muted mt-0.5 text-xs tabular-nums">
                {[
                  r.kind === "anime" ? "Anime" : "Manga",
                  fmt(r),
                  status(r),
                  when(r),
                  count(r),
                ].join(" · ")}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
