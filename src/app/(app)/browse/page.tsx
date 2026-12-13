import type { Metadata } from "next";
import { Suspense } from "react";
import { BrowseFilters } from "@/components/browse/browse-filters";
import { config } from "@/config";
import { parseBrowseParams } from "@/server/catalog/browse-params";
import { browseQueryString } from "@/server/catalog/browse-query";
import { genreChips } from "@/server/catalog/browse-service";
import { BrowseResults, GridSkeleton } from "./results";

export const metadata: Metadata = { title: "Browse · aniima" };

export default function BrowsePage({ searchParams }: PageProps<"/browse">) {
  return (
    <main className="mx-auto max-w-screen-2xl px-4 py-6 md:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">Browse</h1>
      <Suspense fallback={<GridSkeleton />}>
        <BrowseView searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function BrowseView({
  searchParams,
}: {
  searchParams: PageProps<"/browse">["searchParams"];
}) {
  const { filter, after } = parseBrowseParams(await searchParams);
  const genres = await genreChips({ includeNsfw: false });
  return (
    <div className="mt-4 flex flex-col gap-6 lg:flex-row lg:items-start">
      <BrowseFilters
        filter={filter}
        genres={genres}
        debounceMs={config.search.debounceMs}
      />
      <div className="min-w-0 flex-1">
        <Suspense
          key={browseQueryString(filter, after)}
          fallback={<GridSkeleton />}
        >
          <BrowseResults filter={filter} after={after} />
        </Suspense>
      </div>
    </div>
  );
}
