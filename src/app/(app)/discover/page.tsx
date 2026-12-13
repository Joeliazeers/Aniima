import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { config } from "@/config";
import { FirstVisit } from "@/components/recs/first-visit";
import { KindSwitch } from "@/components/recs/kind-switch";
import { PreferencesButton } from "@/components/recs/preferences-sheet";
import { RecCard } from "@/components/recs/rec-card";
import { RecHero } from "@/components/recs/rec-hero";
import { RecSection, RecSkeleton } from "@/components/recs/rec-section";
import { KIND_COOKIE, REC_GRID } from "@/components/recs/shared";
import { requireUser } from "@/server/auth/guards";
import { allGenres } from "@/server/catalog/browse-service";
import { listStatesFor, type ListState } from "@/server/list/service";
import {
  getDiscover,
  getRecPreferences,
  type RecKind,
  type SectionView,
} from "@/server/recs/service";

export const metadata: Metadata = { title: "Discover · aniima" };

const parseKind = (value: unknown): RecKind | undefined =>
  value === "anime" || value === "manga" ? value : undefined;

const HEADING: Record<RecKind, { new: string; rewatch: string }> = {
  anime: { new: "New for you", rewatch: "Worth a rewatch" },
  manga: { new: "New for you", rewatch: "Worth a reread" },
};

/** /discover (docs/plan/05, DESIGN.md "Recommendations"): user data, read per request. */
export default function DiscoverPage({ searchParams }: PageProps<"/discover">) {
  return (
    <main className="mx-auto max-w-screen-2xl px-4 py-6 md:px-6">
      <Suspense fallback={<DiscoverSkeleton />}>
        <Discover searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Discover({
  searchParams,
}: {
  searchParams: PageProps<"/discover">["searchParams"];
}) {
  const user = await requireUser();
  const [params, jar] = await Promise.all([searchParams, cookies()]);
  const kind =
    parseKind(params.kind) ?? parseKind(jar.get(KIND_COOKIE)?.value) ?? "anime";
  const [view, prefs, genres] = await Promise.all([
    getDiscover(user.id, kind),
    getRecPreferences(user.id),
    allGenres(),
  ]);
  const ids = [...view.new.items, ...view.rewatch.items].map((i) => i.id);
  const states = await listStatesFor(user.id, [...new Set(ids)]);
  const [top] = view.new.items;
  const section = (
    v: SectionView,
    heading: string,
    emptyMessage: string,
    body: React.ReactNode,
  ) => (
    <RecSection
      key={v.section}
      section={v.section}
      heading={heading}
      emptyMessage={emptyMessage}
      nextAvailableAt={v.nextAvailableAt?.toISOString() ?? null}
      waitingAtRender={v.waiting}
      timeZone={config.timezone}
      cooldownHours={config.recs.cooldownHours}
    >
      {body}
    </RecSection>
  );
  const unit = kind === "anime" ? "anime" : "manga";

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Discover</h1>
        <PreferencesButton initial={prefs} genres={genres} />
      </div>
      {!view.hasAnyBatch ? (
        <FirstVisit />
      ) : (
        <>
          <div className="mt-4">
            <KindSwitch kind={kind} />
          </div>
          {top?.coverUrl && top.synopsis && (
            <RecHero item={top} kind={kind} state={states.get(top.id)} />
          )}
          {section(
            view.new,
            HEADING[kind].new,
            "Nothing new matches your preferences. Try loosening them.",
            <>
              {view.cold && (
                <p className="text-ink-muted mb-4 text-sm">
                  Rate or import more titles for better picks.{" "}
                  <Link
                    href="/settings#myanimelist"
                    className="text-link font-medium underline-offset-4 hover:underline"
                  >
                    Import from MAL
                  </Link>
                </p>
              )}
              <Picks
                v={view.new}
                kind={kind}
                states={states}
                unit={unit}
                hideable
              />
            </>,
          )}
          {section(
            view.rewatch,
            HEADING[kind].rewatch,
            `None of your completed ${unit} qualify yet. Finish a few more, or loosen your preferences.`,
            <>
              <Picks v={view.rewatch} kind={kind} states={states} unit={unit} />
              {view.rewatch.items.length > 0 &&
                view.rewatch.items.length < config.recs.batchSize && (
                  <p className="text-ink-subtle mt-4 text-sm">
                    Only {view.rewatch.items.length} of your completed {unit}{" "}
                    qualify right now; more appear as you finish titles.
                  </p>
                )}
            </>,
          )}
        </>
      )}
    </>
  );
}

function Picks({
  v,
  kind,
  states,
  unit,
  hideable,
}: {
  v: SectionView;
  kind: RecKind;
  states: Map<number, ListState>;
  unit: string;
  hideable?: true;
}) {
  if (v.items.length === 0)
    return (
      <p className="text-ink-muted text-sm">
        {v.generatedAt
          ? "Every pick in this batch is hidden. New ones come with the next generate."
          : `No picks yet. Generate to get ${unit} picks with their reasons.`}
      </p>
    );
  return (
    <ul className={REC_GRID}>
      {v.items.map((item, i) => (
        <RecCard
          key={item.id}
          item={item}
          kind={kind}
          index={i}
          state={states.get(item.id)}
          hideable={hideable}
        />
      ))}
    </ul>
  );
}

function DiscoverSkeleton() {
  return (
    <div aria-busy>
      <div className="flex items-center justify-between">
        <div className="bg-surface-2 h-8 w-36 rounded-xs motion-safe:animate-pulse" />
        <div className="bg-surface-2 h-11 w-32 rounded-md motion-safe:animate-pulse" />
      </div>
      <div className="bg-surface-2 mt-6 h-64 rounded-lg motion-safe:animate-pulse" />
      <div className="mt-12">
        <RecSkeleton />
      </div>
    </div>
  );
}
