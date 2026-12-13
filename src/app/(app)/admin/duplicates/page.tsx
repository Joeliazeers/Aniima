import type { Metadata } from "next";
import Link from "next/link";
import { AdminSection, AdminShell } from "@/components/admin/admin-shell";
import { DuplicateCard } from "@/components/admin/media-cards";
import { requireAdmin } from "@/server/auth/guards";
import {
  duplicateGroups,
  malMismatchCards,
} from "@/server/admin/tools/service";

export const metadata: Metadata = {
  title: "Duplicates · Admin · aniima",
};

export const instant = false;

export default async function DuplicatesPage() {
  await requireAdmin();
  const [groups, mismatches] = await Promise.all([
    duplicateGroups(),
    malMismatchCards(),
  ]);
  return (
    <AdminShell>
      <AdminSection title="Duplicates">
        <p className="text-ink-muted max-w-[70ch] text-sm">
          The importers skip a record whose IDs point at two different titles
          and log it here. Nothing merges by itself: pick the one to keep and
          the other moves into it (lists, recommendations, external IDs, tags
          and links). AniList entries that MyAnimeList lists as one title show
          up here too; the MyAnimeList title is the suggested keeper.
        </p>
        {groups.length === 0 ? (
          <p className="text-sm">No open conflicts.</p>
        ) : (
          <ul className="grid gap-6">
            {groups.map(({ cards, keepId }) => (
              <li
                key={cards.map((c) => c.id).join("-")}
                className="grid gap-3 md:grid-cols-2 xl:grid-cols-3"
              >
                {cards.map((card) => (
                  <DuplicateCard
                    key={card.id}
                    card={card}
                    others={cards.filter((c) => c.id !== card.id)}
                    suggested={card.id === keepId}
                  />
                ))}
              </li>
            ))}
          </ul>
        )}
      </AdminSection>
      <AdminSection title="MyAnimeList disagrees">
        <p className="text-ink-muted max-w-[70ch] text-sm">
          Each title&apos;s MyAnimeList entry has a different format or start
          year, so MyAnimeList fills only its empty fields and the title keeps
          its current data. Check the MyAnimeList page; a wrong link belongs in
          the title&apos;s external IDs.
        </p>
        {mismatches.length === 0 ? (
          <p className="text-sm">No disagreements.</p>
        ) : (
          <ul className="grid gap-2 text-sm">
            {mismatches.map((card) => (
              <li key={card.id}>
                <Link
                  href={`/admin/media/${String(card.id)}`}
                  className="text-link underline underline-offset-4"
                >
                  {card.titleRomaji}
                </Link>{" "}
                <span className="text-ink-muted">
                  #{card.id}
                  {card.format ? ` · ${card.format}` : ""}
                  {card.startYear ? ` · ${String(card.startYear)}` : ""}
                </span>{" "}
                ·{" "}
                <a
                  href={`https://myanimelist.net/${card.kind}/${String(card.malId)}`}
                  className="text-link underline underline-offset-4"
                  target="_blank"
                  rel="noreferrer"
                >
                  MAL {card.malId}
                </a>
              </li>
            ))}
          </ul>
        )}
      </AdminSection>
    </AdminShell>
  );
}
