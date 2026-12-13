"use client";

import { type ReactNode, useState } from "react";
import { Tabs } from "@/components/ui/tabs";

type Site = "mal" | "anilist";

/** The import sheet's choice of where the list comes from; each panel is server-rendered by the page. */
export function ImportTabs({
  mal,
  anilist,
}: {
  mal: ReactNode;
  anilist: ReactNode;
}) {
  const [site, setSite] = useState<Site>("mal");
  return (
    <div className="grid gap-6">
      <Tabs
        label="Import from"
        items={[
          { id: "mal", label: "MyAnimeList" },
          { id: "anilist", label: "AniList" },
        ]}
        value={site}
        onValueChange={(id) => {
          setSite(id === "anilist" ? "anilist" : "mal");
        }}
      />
      <div role="tabpanel" className="grid gap-10">
        {site === "mal" ? mal : anilist}
      </div>
    </div>
  );
}
