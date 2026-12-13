"use client";

import { useRouter } from "next/navigation";
import { Segmented } from "@/components/ui/segmented";
import type { RecKind } from "@/server/recs/service";
import { KIND_COOKIE } from "./shared";

const YEAR_SECONDS = 365 * 24 * 60 * 60;

/** [Anime | Manga] on /discover, remembered in a cookie (plan 05). */
export function KindSwitch({ kind }: { kind: RecKind }) {
  const router = useRouter();
  return (
    <Segmented
      label="Kind"
      value={kind}
      onValueChange={(next) => {
        document.cookie = `${KIND_COOKIE}=${next}; path=/discover; max-age=${String(YEAR_SECONDS)}; samesite=lax`;
        router.replace(`/discover?kind=${next}`, { scroll: false });
      }}
      items={[
        { id: "anime", label: "Anime" },
        { id: "manga", label: "Manga" },
      ]}
    />
  );
}
