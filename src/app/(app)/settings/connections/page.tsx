import { redirect } from "next/navigation";

/** Connections moved into Settings (2026-12-01); old links and bookmarks land on its MyAnimeList group. */
export default function ConnectionsPage() {
  redirect("/settings#myanimelist");
}
