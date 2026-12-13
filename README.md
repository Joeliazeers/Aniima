# Aniima

Self-hosted anime and manga tracker with its own catalog, MyAnimeList import/sync and recommendations.

**Try it:** https://homeserver-jee.tail9ddeef.ts.net:8443

![Discover page on desktop and mobile](docs/mockups/hero.jpg)

![Home, browse and title pages](docs/mockups/pages.jpg)

## Features

- Anime and manga catalog sourced from AniList, MAL and the anime offline database
- Personal list with MAL import and sync
- Four-section recommendations with a 6-hour cooldown
- Light and dark themes, desktop app (Tauri)

## Stack

Next.js 16, TypeScript, PostgreSQL 18, Drizzle, Better Auth, pg-boss, Tailwind CSS v4, Vitest, Playwright.

## Development

Requires Node 24, pnpm and Docker.

```bash
cp .env.example .env
docker compose -f compose.dev.yaml up -d
pnpm install
pnpm db:migrate
pnpm seed:dev
pnpm dev          # http://localhost:3000
pnpm worker:dev
```

The full plan is in [docs/plan](docs/plan/README.md).
