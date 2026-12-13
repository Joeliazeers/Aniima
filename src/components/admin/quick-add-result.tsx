import Image from "next/image";
import Link from "next/link";
import {
  FORMAT_LABEL,
  SEASON_LABEL,
  STATUS_LABEL,
} from "@/components/media/labels";
import { JobPoller } from "@/components/settings/job-poller";
import { AlertIcon, CheckIcon, SpinnerIcon } from "@/components/ui/icons";
import { config } from "@/config";
import type { QuickAddView } from "@/server/admin/quick-add";
import { mediaPath } from "@/server/catalog/media-path";
import { SaveQuickAdd } from "./save-quick-add";

// Quick add, steps 2–3 (DESIGN.md "Admin"): the job's status, then a read-only preview to save.

const PROVIDER_LABEL = { anilist: "AniList", mal: "MyAnimeList" } as const;
const ERROR = {
  not_found: "doesn't have this ID. Check the link or the kind.",
  unavailable: "didn't answer. Fetch again in a minute.",
  unreadable: "answered with a record we can't read.",
} as const;

function Status({
  icon,
  tone,
  children,
}: {
  icon: typeof CheckIcon;
  tone: string;
  children: React.ReactNode;
}) {
  const Icon = icon;
  return (
    <p role="status" className={`flex items-start gap-2 text-sm ${tone}`}>
      <Icon
        className={`mt-0.5 size-4 shrink-0 ${icon === SpinnerIcon ? "animate-spin motion-reduce:animate-none" : ""}`}
      />
      <span>{children}</span>
    </p>
  );
}

export function QuickAddResult({ view }: { view: QuickAddView }) {
  const from = view.ref ? PROVIDER_LABEL[view.ref.provider] : "The provider";
  const active = view.state === "queued" || view.state === "running";
  if (active)
    return (
      <>
        <JobPoller active intervalMs={config.mal.syncPollMs} />
        <Status icon={SpinnerIcon} tone="text-ink-muted">
          Fetching from {from}…
        </Status>
      </>
    );
  if (!view.record)
    return (
      <Status icon={AlertIcon} tone="text-danger">
        {from} {ERROR[view.error ?? "unreadable"]}
      </Status>
    );

  const { record } = view;
  const f = record.fields;
  const title = f.titleRomaji ?? "Untitled";
  if (view.savedMediaId !== null) {
    const path = mediaPath({
      kind: record.kind,
      id: view.savedMediaId,
      slug: null,
    });
    return (
      <Status icon={CheckIcon} tone="text-semantic-success">
        <span className="text-ink">
          {title} is in the catalog as #{view.savedMediaId}.{" "}
          <Link
            href={`/admin/media/${String(view.savedMediaId)}`}
            className="text-link underline underline-offset-4"
          >
            Edit title
          </Link>
          {" · "}
          <Link href={path} className="text-link underline underline-offset-4">
            Open title
          </Link>
          {" · "}
          <Link
            href={`/browse?${new URLSearchParams({ kind: record.kind, q: title }).toString()}`}
            className="text-link underline underline-offset-4"
          >
            Find it in Browse
          </Link>
        </span>
      </Status>
    );
  }

  const facts = [
    f.format && FORMAT_LABEL[f.format],
    f.status && STATUS_LABEL[f.status],
    f.season && f.seasonYear
      ? `${SEASON_LABEL[f.season] ?? f.season} ${String(f.seasonYear)}`
      : f.startYear && String(f.startYear),
  ].filter(Boolean);
  const counts = [
    f.episodes != null && `${String(f.episodes)} episodes`,
    f.durationMin != null && `${String(f.durationMin)} min each`,
    f.chapters != null && `${String(f.chapters)} chapters`,
    f.volumes != null && `${String(f.volumes)} volumes`,
  ].filter(Boolean);
  const [match] = view.matches;

  return (
    <article
      aria-label={`Preview: ${title}`}
      className="bg-surface-1 border-hairline grid gap-4 rounded-lg border p-4 sm:grid-cols-[160px_1fr] md:p-6"
    >
      <div
        className="relative aspect-[2/3] w-28 overflow-hidden rounded-[6px] sm:w-40"
        style={f.coverColor ? { backgroundColor: f.coverColor } : undefined}
      >
        {f.coverUrl && (
          <Image
            src={f.coverUrl}
            alt=""
            fill
            sizes="160px"
            className="object-cover"
          />
        )}
      </div>
      <div className="grid content-start gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
          {[f.titleEnglish, f.titleNative].filter(Boolean).map((t) => (
            <p
              key={t}
              lang={t === f.titleNative ? "ja" : undefined}
              className="text-ink-muted text-sm"
            >
              {t}
            </p>
          ))}
        </div>
        <p className="text-sm">
          {[record.kind === "anime" ? "Anime" : "Manga", ...facts].join(" · ")}
        </p>
        {(counts.length > 0 || f.startDate) && (
          <p className="text-ink-muted text-sm tabular-nums">
            {[
              ...counts,
              f.startDate && `starts ${f.startDate}`,
              f.endDate && `ends ${f.endDate}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        {record.genres && record.genres.length > 0 && (
          <ul aria-label="Genres" className="flex flex-wrap gap-1.5">
            {record.genres.map((g) => (
              <li
                key={g.name}
                className="bg-surface-2 rounded-xs px-2 py-0.5 text-xs"
              >
                {g.name}
              </li>
            ))}
          </ul>
        )}
        {f.synopsis && (
          <div
            className="text-ink-muted line-clamp-6 max-w-[70ch] text-sm leading-relaxed [&_i]:italic"
            // Sanitized by the provider adapter (server/providers sanitizeSynopsis): only br, i and b survive.
            dangerouslySetInnerHTML={{ __html: f.synopsis }}
          />
        )}
        <p className="text-ink-subtle text-xs">
          {record.externalIds
            .filter((e) => e.provider !== "offline_db")
            .map((e) => `${e.provider} ${e.kind} ${String(e.id)}`)
            .join(" · ")}
          {f.isNsfw && " · NSFW"}
        </p>
        {match ? (
          <Status icon={AlertIcon} tone="text-warning">
            <span className="text-ink">
              {view.matches.length > 1
                ? `Its IDs point to ${String(view.matches.length)} different titles (#${view.matches.map((m) => m.id).join(", #")}): a duplicate to merge, not to add.`
                : `#${String(match.id)} ${match.title} is already in the catalog. `}
              {view.matches.length === 1 && (
                <>
                  <Link
                    href={`/admin/media/${String(match.id)}`}
                    className="text-link underline underline-offset-4"
                  >
                    Edit it
                  </Link>
                  {" · "}
                  <Link
                    href={mediaPath({ ...match, slug: null })}
                    className="text-link underline underline-offset-4"
                  >
                    Open it
                  </Link>
                </>
              )}
            </span>
          </Status>
        ) : (
          <SaveQuickAdd jobId={view.jobId} />
        )}
      </div>
    </article>
  );
}
