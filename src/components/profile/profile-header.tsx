import Image from "next/image";
import Link from "next/link";
import { LockIcon } from "@/components/ui/icons";
import { config } from "@/config";
import type { ProfileHeader } from "@/server/profile/service";

const joined = new Intl.DateTimeFormat("en-US", {
  timeZone: config.timezone,
  month: "long",
  year: "numeric",
});
const LINK =
  "bg-surface-1 border-border-control hover:bg-surface-2 inline-flex h-11 items-center rounded-md border px-3.5 text-sm font-medium";

/** DESIGN.md Profile: avatar, name, @username, joined, age (opt-in), MAL badge; owner actions go to Settings > MyAnimeList. */
export function ProfileHeaderView({
  header,
  owner,
}: {
  header: ProfileHeader;
  owner: boolean;
}) {
  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-4">
      <div className="bg-surface-3 relative grid size-20 shrink-0 place-items-center overflow-hidden rounded-full text-2xl font-semibold">
        {header.image ? (
          <Image
            src={header.image}
            alt=""
            fill
            sizes="80px"
            className="object-cover"
          />
        ) : (
          <span aria-hidden>{header.name.slice(0, 1).toUpperCase()}</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-semibold tracking-tight break-words">
          {header.name}
        </h1>
        <p className="text-ink-subtle text-sm">@{header.username}</p>
        <p className="text-ink-muted mt-1 flex flex-wrap gap-x-3 text-sm">
          <span>Joined {joined.format(header.joinedAt)}</span>
          {header.age !== null && <span>{header.age} years old</span>}
          {header.malUsername && <span>MyAnimeList: {header.malUsername}</span>}
          {!header.profilePublic && (
            <span className="inline-flex items-center gap-1">
              <LockIcon className="size-3.5" /> Only you can see this page
            </span>
          )}
        </p>
      </div>
      {owner && (
        <div className="flex flex-wrap gap-2">
          {header.malUsername ? (
            <>
              <Link href="/settings#myanimelist" className={LINK}>
                Sync to MAL
              </Link>
              <Link href="/settings#myanimelist" className={LINK}>
                Import your list
              </Link>
            </>
          ) : (
            <Link href="/settings#myanimelist" className={LINK}>
              Import or sync your list
            </Link>
          )}
        </div>
      )}
    </header>
  );
}
