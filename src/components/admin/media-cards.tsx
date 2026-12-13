import Link from "next/link";
import { mergeMedia } from "@/app/(app)/admin/actions";
import type { MediaCard } from "@/server/admin/tools/service";
import { ToolForm } from "./tool-form";

const PANEL = "bg-surface-1 border-hairline grid gap-2 rounded-lg border p-4";

/** One title in a side-by-side group: what identifies it, and the button that keeps it. */
export function DuplicateCard({
  card,
  others,
  suggested,
}: {
  card: MediaCard;
  others: MediaCard[];
  /** The MAL title of an AniList split (docs/plan/03): the keeper the importer suggests. */
  suggested: boolean;
}) {
  const ids = card.externalIds.map(
    (e) => `${e.provider} ${String(e.externalId)}`,
  );
  return (
    <article className={PANEL}>
      <h3 className="text-base font-semibold tracking-tight">
        <Link
          href={`/admin/media/${String(card.id)}`}
          className="text-link underline underline-offset-4"
        >
          {card.titleRomaji}
        </Link>
      </h3>
      <p className="text-ink-muted text-sm">
        #{card.id} · {card.kind}
        {card.format ? ` · ${card.format}` : ""}
        {card.startYear ? ` · ${String(card.startYear)}` : ""} ·{" "}
        {card.visibility}
      </p>
      <p className="text-ink-subtle text-xs">
        {ids.length ? ids.join(" · ") : "no external ID"} ·{" "}
        {card.listed === 1 ? "1 list" : `${String(card.listed)} lists`}
      </p>
      {suggested && (
        <p className="text-ink text-xs font-medium">
          Suggested keeper · MyAnimeList
        </p>
      )}
      <ToolForm
        action={mergeMedia}
        hidden={{
          keepId: card.id,
          dropIds: others.map((o) => o.id).join(","),
        }}
        label={
          others.length === 1
            ? "Keep this, merge the other into it"
            : `Keep this, merge the other ${String(others.length)} into it`
        }
        confirm="Merge for good? The other title is deleted after its lists, IDs and links move here."
      />
    </article>
  );
}
