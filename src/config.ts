/**
 * Every tunable from docs/plan (03–07). Change values here, never inline.
 * Changing anything under `recs.weights` or `recs.taste` means bumping `recs.algoVersion`.
 */
/** ISO 3166-1 alpha-2 codes, for `streaming` below. */
const SOUTHEAST_ASIA = [
  "ID",
  "MY",
  "SG",
  "PH",
  "TH",
  "VN",
  "BN",
  "KH",
  "LA",
  "MM",
];

export const config = {
  timezone: "Asia/Jakarta",

  /**
   * The Windows shell (docs/plan/10). `shellOrigins`: the origins its bootstrap page runs on (Tauri's
   * custom protocol), allowed to read /api/health cross-origin so a 502/503 is not mistaken for "up".
   * `releaseFile`: the only names /desktop/<file> serves from the release directory.
   */
  desktop: {
    shellOrigins: [
      "http://tauri.localhost",
      "https://tauri.localhost",
      "tauri://localhost",
    ],
    releaseFile:
      /^(latest\.json|aniima_[0-9A-Za-z.+-]+_x64-setup\.exe(\.sig)?)$/,
  },

  db: {
    webPoolMax: 10,
    workerPoolMax: 5,
    connectTimeoutSeconds: 5,
  },

  /**
   * The detail page's "Watch on" (docs/plan/06). `sites`: the only AniList streaming sites shown, in this
   * order (`names` = AniList's spellings of one service); `regions` = where it is offered (omitted =
   * everywhere). A viewer with no known region sees only the everywhere ones. `channels` are YouTube
   * channels AniList has no entry for: a search of the channel for the title, shown only in their regions
   * and only for a title AniList lists a YouTube link for. `regionChoices` fill the settings select.
   */
  streaming: {
    sites: [
      { names: ["Netflix"] },
      { names: ["Crunchyroll"] },
      { names: ["Bilibili TV"], regions: SOUTHEAST_ASIA },
      {
        names: ["iQ", "iQIYI"],
        regions: [...SOUTHEAST_ASIA, "TW", "HK", "MO"],
      },
      { names: ["WeTV"], regions: SOUTHEAST_ASIA },
      { names: ["Disney Plus"] },
      { names: ["Amazon Prime Video", "Prime Video"] },
      { names: ["Hulu"], regions: ["US", "JP"] },
      {
        names: ["HIDIVE"],
        regions: ["US", "CA", "GB", "IE", "AU", "NZ", "MX", "BR"],
      },
      { names: ["Viki"] },
      { names: ["Apple TV+"] },
      { names: ["Tubi TV"], regions: ["US", "CA", "GB", "AU", "MX"] },
      { names: ["Laftel"], regions: ["KR"] },
      { names: ["YouTube"] },
    ] as { names: string[]; regions?: string[] }[],
    channels: [
      {
        key: "muse",
        label: "Muse Asia",
        handle: "MuseAsia",
        mono: "M",
        color: "#d4202b",
        regions: [...SOUTHEAST_ASIA, "IN"],
      },
      {
        key: "ani-one",
        label: "Ani-One Asia",
        handle: "AniOneAsia",
        mono: "A",
        color: "#f28c28",
        regions: [...SOUTHEAST_ASIA, "IN"],
      },
    ],
    regionChoices: [
      ...SOUTHEAST_ASIA,
      ...["IN", "JP", "KR", "TW", "HK", "MO", "US", "CA", "GB", "IE", "AU"],
      ...["NZ", "DE", "FR", "ES", "IT", "NL", "BR", "MX"],
    ],
  },

  /** /api/health turns 503 when a pg-boss job has waited this long past its start time: the worker is down. */
  health: { queueLagMinutes: 15 },

  /** `pageSize` is the browse grid: 48 divides into 2, 3, 4 and 6 columns. */
  pagination: { pageSize: 48 },

  auth: {
    usernameMinLength: 3,
    usernameMaxLength: 20,
    passwordMinLength: 10,
    /** ADMIN_PASSWORD is generated (`openssl rand -base64 24`), so it can be held to more. */
    adminPasswordMinLength: 20,
    displayNameMaxLength: 40,
    sessionDays: 30,
    /** Sliding expiry: a session used after this long is extended by another `sessionDays`. */
    sessionRefreshHours: 24,
    signInAttemptsPerMinute: 5,
    registrationsPerHour: 3,
    /**
     * The only hops in front of web (Tailscale serve, docker-proxy) connect over loopback. Listing them
     * makes the limiter take the rightmost untrusted `x-forwarded-for` entry, so a client-written entry
     * neither picks its own bucket nor, if the proxy appends, collapses everyone into one shared bucket.
     */
    trustedProxies: ["127.0.0.1", "::1"],
    // The Vercel project that only rewrites to this server; BETTER_AUTH_URL stays the Funnel URL.
    proxyHost: "aniima.vercel.app",
  },

  /** score: whole 1–10 or none, same as MAL (lossless sync, docs/plan/04 §4.3). */
  list: {
    notesMaxLength: 2000,
    scoreMin: 1,
    scoreMax: 10,
    pageSize: 50,
    customTitleMaxLength: 200,
    /** Column limits (smallint, int), shared by the editor inputs and the actions' Zod schema. */
    repeatCountMax: 32_767,
    countMax: 2_147_483_647,
  },

  profile: {
    topGenres: 5,
    currentlyReadingRow: 6,
    /** Titles per "This Season" row on the profile. */
    shelfSize: 12,
    defaultEpisodeMinutes: 24,
  },

  search: {
    debounceMs: 200,
    maxResults: 8,
    /** Browse `q` is cut here; longer input is never a title. */
    maxQueryLength: 100,
    /** pg_trgm `<%` cutoff for the typo fallback (docs/plan/02, "Evidence"). */
    typoWordSimilarity: 0.5,
  },
  /** Landing (docs/plan/04 §4.5): the trending strip, and how many of its covers the hero collage shows. */
  landing: { trendingCount: 12, collageCount: 12 },
  /** Titles per row on /home (Continue watching/reading, Recently updated). */
  home: { rowSize: 12 },
  browse: { minYear: 1900, maxYear: 2100, scoreMax: 10, scoreStep: 0.5 },

  catalog: {
    upsertBatchSize: 500,
    anilistPageSize: 50,
    /** Long imports log their progress every this many requests (~2 min of AniList at 25/min). */
    progressLogEvery: 50,
    malRequestsPerSecond: 1,
    malSeasonPageSize: 500,
    /** ~7 h: MAL answers in ~1.3 s per title, so a run ends by ~06:00 WIB (docs/plan/03). */
    malEnrichMaxPerRun: 19_000,
    /** PVs kept per title (the detail page's chips): MAL's oldest ones, i.e. PV 1 and PV 2. */
    maxVideos: 2,
    /** After the backfill, MAL rows not fetched for this long are due again (4 weekly runs × 19k ≈ 76k titles). */
    malEnrichStaleDays: 28,
    /** After the backfill, the nightly enrich cron only does work on this weekday (in `timezone`). */
    malReenrichWeekday: "Sat",
    /**
     * MAL takes a title over only when it agrees (docs/plan/03, "Identity"): same format family and a start year
     * within this many years. Formats not listed are their own family.
     */
    takeoverYearTolerance: 1,
    formatFamilies: {
      tv: "series",
      tv_short: "series",
      ona: "series",
      ova: "extra",
      special: "extra",
      manga: "print",
      manhwa: "print",
      manhua: "print",
      one_shot: "print",
      doujin: "print",
      novel: "novel",
      light_novel: "novel",
    } as Partial<Record<string, string>>,
    /** Monthly refresh skips titles fetched more recently than this, which also makes it resumable. */
    refreshFinishedStaleDays: 25,
    providerMaxRetries: 5,
    providerBackoffBaseMs: 2000,
    /** Requests a provider may get back-to-back after an idle spell: none, keep the pace even. */
    providerBurst: 1,
    providerTimeoutMs: 60_000,
    /** This many IDs in a row failing with one HTTP status are an outage, not bad IDs (03). */
    outageStreak: 20,
    tagMinRank: 60,
    /** import_run.notes counts every clamped provider date but keeps only this many as examples. */
    clampedDateExamples: 5,
    bayesPopularityPercentile: 0.7,
    imageCacheTtlSeconds: 30 * 24 * 60 * 60,
  },

  /**
   * Every CDN the catalog stores cover URLs for: next/image's remotePatterns and the admin form's check.
   * A shared host is held to the path the catalog uses (a `/**` glob, as next/image reads it).
   */
  images: {
    remotePatterns: [
      { hostname: "s4.anilist.co" },
      { hostname: "cdn.myanimelist.net" },
      { hostname: "cdn.anidb.net" },
      { hostname: "cdn.anisearch.com" },
      { hostname: "cdn.anime-planet.com" },
      { hostname: "media.kitsu.app" },
      {
        hostname: "raw.githubusercontent.com",
        pathname: "/manami-project/anime-offline-database/**",
      },
      // PV thumbnails (components/media/trailer.tsx).
      { hostname: "i.ytimg.com" },
    ],
  },

  /** The admin panel (DESIGN.md "Admin"): table pages, the dashboard's windows, the media form's limits. */
  admin: {
    pageSize: 50,
    titleMaxLength: 300,
    synonymsMax: 50,
    synopsisMaxLength: 10_000,
    episodesMax: 10_000,
    durationMaxMin: 1_000,
    chaptersMax: 100_000,
    volumesMax: 1_000,
    tempPasswordBytes: 12,
    recentImports: 10,
    failedJobsDays: 7,
    failedJobsShown: 20,
    /** Bulk import (JSON/CSV): rows and bytes per upload, so one request stays a short transaction. */
    bulkMaxRows: 500,
    bulkMaxBytes: 1_000_000,
    /** Admin → Duplicates: identity conflicts scanned from recent import runs. */
    duplicateGroupsScanned: 200,
  },

  anilist: {
    /** Entries per request of a user's list (AniList's maximum). */
    listChunkSize: 500,
  },

  mal: {
    syncPollMs: 2000,
    /** PKCE verifier: 64 random bytes = 86 base64url chars (MAL wants 43–128). */
    verifierBytes: 64,
    stateBytes: 32,
    /** The link cookie (state + verifier) lives as long as a person needs to log in at MAL. */
    linkCookieMaxAgeSeconds: 10 * 60,
    /** Entries per page of a MAL user list (MAL's maximum). */
    listPageSize: 1000,
    /** An uploaded XML export (gzipped or not), before and after unzipping. */
    xmlMaxBytes: 20 * 1024 * 1024,
    /** A sync writes its progress to user_job every this many entries (and at the end). */
    syncProgressEvery: 5,
    /** list_entry rows written per transaction during an import. */
    importBatchSize: 200,
    /** An XML export with more entries than this is refused: bigger than any real MAL list, and it rides in user_job.params. */
    importMaxEntries: 30_000,
    /** Missing titles one import may fetch from MAL (~1.3 s each, ~11 min); the rest wait for the catalog crons. */
    importMaxMissingFetch: 500,
    /** Refresh this long before expiry, so a token never runs out mid-import. */
    tokenRefreshMarginSeconds: 5 * 60,
  },

  worker: {
    bossPoolMax: 2,
    /** pg-boss waits this long for running jobs after SIGTERM; compose's stop_grace_period is longer. */
    stopTimeoutMs: 30_000,
    /** In `timezone`. The backup (03:00) and catalog snapshot (05:00) run outside pg-boss (docs/plan/08). */
    cron: {
      catalog_refresh_releasing: "30 3 * * *",
      catalog_seasonal: "0 4 * * 1",
      catalog_refresh_finished: "30 4 1 * *",
      catalog_enrich_mal: "0 23 * * *", // nightly; gated to malReenrichWeekday once the backfill is done
      recs_prune: "45 2 * * *",
    },
    /** Every queue: one job queued or active at a time (pg-boss `exclusive`), see docs/plan/03 "Pipelines". */
    queue: {
      expireInSeconds: 24 * 60 * 60, // pg-boss maximum; long seeds run for hours
      heartbeatSeconds: 60, // a killed worker's job is retried after this, not after expireInSeconds
      retryLimit: 3,
      retryDelay: 5 * 60,
      retryBackoff: true,
    },
  },

  /** "Similar" row on a detail page (docs/plan/05, "Similar titles"). */
  similar: {
    limit: 12,
    /** Quality floor: the pick must be one people rate well. */
    minScore: 6.5,
    /** Best tag overlaps kept before the kind / visibility filter, then before the exact re-rank. */
    tagPool: 600,
    rerankPool: 200,
    /** Relation hops that make a title part of the same franchise, so it is not "similar". */
    franchiseDepth: 6,
    weights: { tag: 0.65, genre: 0.25, score: 0.1 },
  },
  recs: {
    algoVersion: 2,
    batchSize: 10,
    /** New sections (05): this many taste picks lead the batch; the rest are surprises. */
    forYou: 4,
    /** Surprise draw size before the franchise rule and de-duplication trim it to the batch. */
    surprisePool: 60,
    cooldownHours: 6,
    defaultMinScore: 7,
    minScoreStep: 0.5,
    keepBatches: 5,
    freshnessBatches: 2,
    candidateLimit: 1500,
    /** Below this many candidates the last batches' picks are allowed again (05, freshness). */
    freshnessMinPool: 50,
    coldStartMinEntries: 5,
    /** Franchise rule and MMR run on this many best-scored candidates, not the whole pool. */
    rerankPool: 100,
    /** Prequel hops walked back by the franchise rule (bounds a relation cycle too). */
    franchiseMaxDepth: 10,
    mmrLambda: 0.75,
    planningBoost: 0.05,
    reasons: {
      max: 2,
      /** "Because you rated X" / "who made 3 of your favorites": a favorite is a title scored this or higher. */
      favoriteScore: 8,
      /** Tags a favorite must share with a pick to be named as its reason. */
      minSharedTags: 3,
      minCreatorFavorites: 2,
      genreNames: 2,
    },
    taste: {
      scoreWeightClamp: 2,
      recencyHalfLifeMonths: 18,
      unscoredWeights: {
        completed: 0.6,
        current: 0.4,
        paused: 0.1,
        planning: 0.2,
        dropped: -1,
      },
    },
    weights: {
      relevance: { genre: 0.45, tag: 0.3, org: 0.1 },
      final: { relevance: 0.6, quality: 0.25, popularity: 0.1, jitter: 0.05 },
    },
    rewatch: {
      recentlyFinishedDays: 90,
      /** An unscored completed title in these formats sits out; other formats use the community score (05). */
      sideFormats: ["special", "ova", "music", "one_shot"],
      /** "Finished 3 years ago" is a reason from this long on. */
      sinceReasonMonths: 12,
    },
  },
} as const;
