import { getCurrentUser } from "@/server/auth/guards";
import { recsReady } from "@/server/recs/service";

/** A small dot beside "Discover" while a rec section is off cooldown. Renders nothing for guests. */
export async function RecReadyDot() {
  const user = await getCurrentUser();
  if (!user || !(await recsReady(user.id))) return null;
  return (
    <>
      <span
        aria-hidden
        className="bg-primary ml-1.5 inline-block size-2 rounded-full align-middle"
      />
      <span className="sr-only"> (new recommendations ready)</span>
    </>
  );
}
