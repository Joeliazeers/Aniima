"use client";

import { useState } from "react";
import { unlinkMal } from "@/app/(app)/settings/connections/actions";
import { SECONDARY } from "./sheet-button";

/** Unlinking stops imports and sync, so it confirms once (DESIGN.md button-danger). */
export function UnlinkMal({ malUsername }: { malUsername: string }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming)
    return (
      <button
        type="button"
        onClick={() => {
          setConfirming(true);
        }}
        className={SECONDARY}
      >
        Unlink
      </button>
    );
  return (
    <form
      action={unlinkMal}
      role="group"
      aria-label="Confirm unlink"
      className="grid basis-full gap-3"
    >
      <p className="text-sm">
        Unlink @{malUsername}? Your list here stays; import and sync stop until
        you link again.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            setConfirming(false);
          }}
          className={SECONDARY}
        >
          Keep it linked
        </button>
        <button
          type="submit"
          className="bg-danger-fill text-on-primary inline-flex h-11 items-center rounded-md px-3.5 text-sm font-medium"
        >
          Unlink MyAnimeList
        </button>
      </div>
    </form>
  );
}
