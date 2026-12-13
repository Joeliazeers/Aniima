import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProfileHeaderView } from "@/components/profile/profile-header";
import { ProfileShelves } from "@/components/profile/shelves";
import { KindStatsSection } from "@/components/profile/stats";
import { getCurrentUser } from "@/server/auth/guards";
import {
  getProfile,
  getProfileShelves,
  getProfileStats,
} from "@/server/profile/service";

export const metadata: Metadata = { title: "Profile · aniima" };

/** Public profile (docs/plan/04 §4.4). Private or unknown: the 404 page, same as an unknown title. */
export default function ProfilePage({ params }: PageProps<"/u/[username]">) {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <Suspense
        fallback={
          <div
            aria-busy
            className="bg-surface-2 h-24 rounded-md motion-safe:animate-pulse"
          />
        }
      >
        <Profile params={params} />
      </Suspense>
    </main>
  );
}

async function Profile({
  params,
}: {
  params: PageProps<"/u/[username]">["params"];
}) {
  const [{ username }, viewer] = await Promise.all([params, getCurrentUser()]);
  const profile = await getProfile(decodeURIComponent(username), viewer?.id);
  if (!profile.found) notFound();
  const [stats, shelves] = await Promise.all([
    getProfileStats(profile.header.userId),
    getProfileShelves(profile.header.userId),
  ]);
  return (
    <div className="grid gap-10 [&>*]:min-w-0">
      <ProfileHeaderView header={profile.header} owner={profile.owner} />
      <ProfileShelves shelves={shelves} owner={profile.owner} />
      <KindStatsSection kind="anime" stats={stats.anime} />
      <KindStatsSection kind="manga" stats={stats.manga} />
    </div>
  );
}
