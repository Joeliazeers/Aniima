import { connection } from "next/server";
import { Suspense } from "react";
import { config } from "@/config";
import { DataSources } from "@/components/data-sources";
import { CollageFrame, CoverCollage, Hero } from "@/components/landing/hero";
import {
  ClosingCta,
  FeatureList,
  TrendingSkeleton,
  TrendingStrip,
} from "@/components/landing/sections";
import { trendingThisSeason } from "@/server/catalog/browse-service";

// The text is the static shell; the covers stream from the hourly `use cache` entry (04 §4.5, "ISR every
// hour"). connection() keeps the catalog query out of `next build`, which has no database.
export default function HomePage() {
  return (
    <main>
      <Hero
        collage={
          <Suspense fallback={<CollageFrame />}>
            <SeasonCollage />
          </Suspense>
        }
      />
      <Suspense fallback={<TrendingSkeleton />}>
        <SeasonTrending />
      </Suspense>
      <FeatureList />
      <ClosingCta />
      <DataSources className="mx-auto mt-16 max-w-screen-2xl px-4 pb-12 md:px-6" />
    </main>
  );
}

async function SeasonCollage() {
  await connection();
  const { items } = await trendingThisSeason();
  return <CoverCollage covers={items.slice(0, config.landing.collageCount)} />;
}

async function SeasonTrending() {
  await connection();
  return <TrendingStrip trending={await trendingThisSeason()} />;
}
