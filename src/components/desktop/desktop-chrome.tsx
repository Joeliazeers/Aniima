import { Suspense } from "react";
import { RecReadyDot } from "@/components/recs/ready-dot";
import { getCurrentUser } from "@/server/auth/guards";
import { DesktopShell } from "./desktop-shell";

/** Server half of the shell chrome: the session it needs. The client half renders nothing in a browser. */
export async function DesktopChrome({ debounceMs }: { debounceMs: number }) {
  const user = await getCurrentUser();
  return (
    <DesktopShell
      debounceMs={debounceMs}
      account={
        user && {
          handle: user.username ?? user.name,
          profileHref: user.username ? `/u/${user.username}` : null,
          admin: user.role === "admin",
        }
      }
      readyDot={
        user && (
          <Suspense>
            <RecReadyDot />
          </Suspense>
        )
      }
    />
  );
}
