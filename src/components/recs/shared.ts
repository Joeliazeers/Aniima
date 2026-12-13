// Plain values shared by the server page and the client leaves of /discover.

/** Below 1024px one snap-scroll row (150px cards, the next peeking); from 1024px 5 columns (DESIGN.md). */
export const REC_GRID =
  "-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-x-4 overflow-x-auto px-4 pb-2 md:-mx-6 md:scroll-px-6 md:px-6 lg:mx-0 lg:grid lg:grid-cols-5 lg:gap-y-6 lg:overflow-visible lg:px-0 lg:pb-0 [&>li]:w-[150px] [&>li]:shrink-0 [&>li]:snap-start lg:[&>li]:w-auto";

/** [Anime | Manga] on /discover is remembered in this cookie (plan 05). */
export const KIND_COOKIE = "discover_kind";
