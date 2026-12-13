import Link from "next/link";
import { getCurrentUser } from "@/server/auth/guards";
import { listStatesFor } from "@/server/list/service";
import { EntryPanel } from "./entry-panel";

/** Per-request (never cached, unlike the page around it): the viewer's entry for this title. */
export async function DetailListControls({
  mediaId,
  title,
}: {
  mediaId: number;
  title: string;
}) {
  const user = await getCurrentUser();
  if (!user)
    return (
      <p className="text-ink-muted text-sm">
        <Link
          href="/login"
          className="text-link font-medium underline-offset-4 hover:underline"
        >
          Log in
        </Link>{" "}
        to add this to your list.
      </p>
    );
  const state = (await listStatesFor(user.id, [mediaId])).get(mediaId);
  return state ? (
    <EntryPanel mediaId={mediaId} title={title} state={state} />
  ) : null;
}

/** Holds the controls' height while the session is read, so nothing below shifts (CLS, docs/plan/07). */
export function DetailListControlsSkeleton() {
  return (
    <div
      aria-hidden
      className="bg-surface-2 h-11 w-40 rounded-md motion-safe:animate-pulse"
    />
  );
}
