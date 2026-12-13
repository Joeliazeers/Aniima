import type { Metadata } from "next";
import { Suspense } from "react";
import { DataSources } from "@/components/data-sources";
import { AnilistImport } from "@/components/settings/anilist-import";
import { ImportTabs } from "@/components/settings/import-tabs";
import { JobStatus } from "@/components/settings/job-status";
import { MalAccount } from "@/components/settings/mal-account";
import { MalImport } from "@/components/settings/mal-import";
import { MalSync } from "@/components/settings/mal-sync";
import { PrivacyForm } from "@/components/settings/privacy-form";
import { RegionForm } from "@/components/settings/region-form";
import { SettingRow, SettingsGroup } from "@/components/settings/setting-row";
import { SECONDARY, SheetButton } from "@/components/settings/sheet-button";
import { config } from "@/config";
import { requireUser } from "@/server/auth/guards";
import { malJobs } from "@/server/mal/jobs-view";
import { getLinkStatus } from "@/server/mal/link";
import { syncView } from "@/server/mal/sync";
import { getSavedRegion } from "@/server/profile/region";
import { getPrivacy } from "@/server/profile/service";

export const metadata: Metadata = { title: "Settings · aniima" };

const EXPORTS = [
  { format: "json", label: "JSON" },
  { format: "mal", label: "MyAnimeList XML" },
] as const;

/** Holds a group's height while its data streams in, so nothing below shifts (docs/plan/07). */
function GroupSkeleton({ rows }: { rows: number }) {
  return (
    <div
      aria-busy
      style={{ height: `${String(rows * 4 + 2)}rem` }}
      className="bg-surface-1 rounded-lg motion-safe:animate-pulse"
    />
  );
}

/**
 * Settings (DESIGN.md Settings, docs/plan/06): one page of short groups, each setting one row with its (i).
 * MyAnimeList import and sync live here too; their forms open in sheets.
 */
export default function SettingsPage({ searchParams }: PageProps<"/settings">) {
  return (
    <main className="mx-auto grid max-w-2xl gap-8 px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <Suspense fallback={<GroupSkeleton rows={3} />}>
        <Profile />
      </Suspense>
      <Suspense fallback={<GroupSkeleton rows={1} />}>
        <Region />
      </Suspense>
      <Suspense fallback={<GroupSkeleton rows={3} />}>
        <MyAnimeList searchParams={searchParams} />
      </Suspense>
      <SettingsGroup id="export" title="Export">
        <SettingRow
          label="Download your list"
          labelId="export-list"
          info="JSON keeps everything. The MyAnimeList file can be imported on myanimelist.net; custom titles have no MAL id and are left out."
        >
          <div
            role="group"
            aria-labelledby="export-list"
            className="flex gap-2"
          >
            {EXPORTS.map(({ format, label }) => (
              <a
                key={format}
                href={`/api/list/export?format=${format}`}
                download
                className={SECONDARY}
              >
                {label}
              </a>
            ))}
          </div>
        </SettingRow>
      </SettingsGroup>
      <DataSources />
    </main>
  );
}

const NAMES = new Intl.DisplayNames("en", { type: "region" });
const REGIONS = config.streaming.regionChoices
  .map((code) => ({ code, name: NAMES.of(code) ?? code }))
  .sort((a, b) => a.name.localeCompare(b.name));

async function Profile() {
  const user = await requireUser();
  const privacy = await getPrivacy(user.id);
  return privacy && <PrivacyForm initial={privacy} />;
}

async function Region() {
  const user = await requireUser();
  return (
    <RegionForm initial={await getSavedRegion(user.id)} choices={REGIONS} />
  );
}

/** MAL link, import, sync and their jobs (docs/plan/03, "MAL user integration"). */
async function MyAnimeList({
  searchParams,
}: {
  searchParams: PageProps<"/settings">["searchParams"];
}) {
  const user = await requireUser();
  const [status, sync, jobs, { mal }] = await Promise.all([
    getLinkStatus(user.id),
    syncView(user.id),
    malJobs(user.id),
    searchParams,
  ]);
  const linked = status !== null && !status.reauthRequired;
  return (
    <SettingsGroup id="myanimelist" title="MyAnimeList">
      <MalAccount
        status={status}
        outcome={typeof mal === "string" ? mal : undefined}
      />
      <SettingRow
        label="Import a list"
        labelId="mal-import"
        info="Adds titles from MyAnimeList (your account, a username or an XML export) or AniList. Titles you already have keep the newer change."
      >
        <SheetButton label="Import…" title="Import a list">
          <ImportTabs
            mal={<MalImport linked={linked} />}
            anilist={<AnilistImport />}
          />
        </SheetButton>
      </SettingRow>
      {linked && (
        <SettingRow
          label="Sync to MAL"
          labelId="mal-sync"
          info="Sends your list's changes to MyAnimeList. You see every change before it's sent, and nothing on MAL is ever deleted."
        >
          <SheetButton label="Preview changes" title="Sync to MyAnimeList">
            <MalSync preview={sync.preview} running={sync.running} />
          </SheetButton>
        </SettingRow>
      )}
      <JobStatus jobs={jobs.jobs} active={jobs.active} />
    </SettingsGroup>
  );
}
