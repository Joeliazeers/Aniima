import { startMalLink } from "@/app/(app)/settings/connections/actions";
import { AlertIcon, CheckIcon, WarningIcon } from "@/components/ui/icons";
import { config } from "@/config";
import type { getLinkStatus } from "@/server/mal/link";
import { SettingRow } from "./setting-row";
import { UnlinkMal } from "./unlink-mal";

type LinkStatus = Awaited<ReturnType<typeof getLinkStatus>>;

const PRIMARY =
  "bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed inline-flex h-11 items-center rounded-md px-3.5 text-sm font-medium transition-colors duration-120 ease-out motion-reduce:transition-none";

/** What the callback's `?mal=` says happened (docs/plan/03, Linking). */
const OUTCOME: Record<string, { tone: "ok" | "error"; text: string }> = {
  linked: { tone: "ok", text: "MyAnimeList is linked." },
  denied: {
    tone: "error",
    text: "You cancelled on MyAnimeList, so nothing was linked.",
  },
  expired: {
    tone: "error",
    text: "That link request expired or was started in another tab. Try again.",
  },
  failed: {
    tone: "error",
    text: "MyAnimeList didn't accept the link. Try again in a minute.",
  },
};

const when = new Intl.DateTimeFormat("en-US", {
  timeZone: config.timezone,
  dateStyle: "medium",
  timeStyle: "short",
});

const INFO =
  "Link your MAL account to import your list in one go and send your changes back. Nothing on MAL is ever deleted.";

/** Settings > MyAnimeList, the Account row: link, re-link or unlink, and what the callback reported. */
export function MalAccount({
  status,
  outcome,
}: {
  status: LinkStatus;
  outcome?: string;
}) {
  const message = outcome ? OUTCOME[outcome] : undefined;
  const notice = message && (
    <p
      role={message.tone === "error" ? "alert" : "status"}
      className="flex items-start gap-2"
    >
      {message.tone === "error" ? (
        <AlertIcon className="text-danger mt-0.5 size-4 shrink-0" />
      ) : (
        <CheckIcon className="text-semantic-success mt-0.5 size-4 shrink-0" />
      )}
      {message.text}
    </p>
  );
  if (!status)
    return (
      <SettingRow
        label="Account"
        labelId="mal-account"
        info={INFO}
        note={notice}
      >
        <span className="text-ink-subtle text-sm">Not linked</span>
        <form action={startMalLink}>
          <button type="submit" className={PRIMARY}>
            Link MyAnimeList
          </button>
        </form>
      </SettingRow>
    );
  if (status.reauthRequired)
    return (
      <SettingRow
        label="Account"
        labelId="mal-account"
        info={INFO}
        note={
          <>
            {notice}
            <p className="flex items-start gap-2">
              <WarningIcon className="text-warning mt-0.5 size-4 shrink-0" />
              MyAnimeList asks you to log in again as @{status.malUsername}.
              Import and sync wait until you do.
            </p>
          </>
        }
      >
        <form action={startMalLink}>
          <button type="submit" className={PRIMARY}>
            Link again
          </button>
        </form>
      </SettingRow>
    );
  return (
    <SettingRow
      label="Account"
      labelId="mal-account"
      info={INFO}
      note={
        <>
          {notice}
          <p className="text-ink-subtle text-xs">
            Last import{" "}
            {status.lastImportAt ? when.format(status.lastImportAt) : "never"} ·
            last sync{" "}
            {status.lastSyncAt ? when.format(status.lastSyncAt) : "never"}
          </p>
        </>
      }
    >
      <span className="text-sm font-medium">@{status.malUsername}</span>
      <UnlinkMal malUsername={status.malUsername} />
    </SettingRow>
  );
}
