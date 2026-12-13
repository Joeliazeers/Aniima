# Product

<!-- impeccable:product-schema 1 -->

## Platform

web, plus a Windows desktop shell (Tauri remote shell around the same web app, `docs/plan/10-desktop.md`)

## Users

- **Now:** the owner and friends. Anime and manga fans who keep (or kept) a MyAnimeList list and log progress episode by episode, chapter by chapter.
- **Later:** open public sign-up. Landing and onboarding must make sense to a stranger, but persuasion is not a priority yet.
- **Admin:** the owner, who curates the catalog (quick-adds upcoming titles, merges duplicates, promotes custom entries).

Jobs: log "watched episode 7" in one tap, see what's airing this season, keep the MAL list in step without losing data, and get something worth watching or reading next.

## Product Purpose

A self-hosted anime + manga tracker with its own catalog (seeded from AniList, enriched from MAL, the offline DB and AniDB). Success: the list is the one place a user tracks, imports from MAL are lossless, and recommendations get acted on.

## Positioning

Lossless MAL import and sync, plus recommendations that explain themselves. Fast, clean, no ads.

## Operating Context

- Quick progress logging on phone (bottom tab bar) or desktop; list management in a dense table, the default desktop view.
- Seasonal rhythm: "This Season" is derived from today's date in Asia/Jakarta (Jan–Mar winter … Oct–Dec fall).
- Runs on one home server behind Tailscale Funnel; importers and provider calls happen only in the background worker.

## Capabilities and Constraints

- **List:** statuses Watching/Reading (kind-aware labels), Completed, Plan, Paused (MAL "On-Hold"), Dropped. Reaching the total auto-completes with Undo. Rewatch/Reread. Score 1–10, whole numbers only (keeps MAL sync lossless). Private custom entries for titles not in the catalog.
- **MAL:** import (linked account, public username or XML upload) and sync with a dry-run diff first. Deletes are never pushed to MAL.
- **Recommendations:** 4 sections (New Anime ★, New Manga ★, Rewatch Anime, Reread Manga), 10 items each, every pick carries its reason. One generate per section per 6 hours, enforced server-side; changing preferences does not reset it. "Not interested" feedback.
- **Catalog:** the score shown is the MAL mean (fallback AniList / 10). NSFW is stored but hidden unless the user opts in. Light novels count as manga, filterable by format.
- **Auth:** username + password, no email in v1 (admin-assisted password reset). Age shown only if the user opts in. Profiles public by default, can be made private.
- **Language:** English first, every string through one `t()` helper; Bahasa Indonesia later. Titles in romaji by default, with an English/Romaji/Native preference.
- **Undecided:** the final product name; when public sign-up opens.

## Brand Commitments

- Name: **aniima** (working name, may change).
- Personality: calm, focused, slightly playful.
- Cover art is the hero; the UI stays quiet and neutral around it (user-stated, binding).
- No ads.

## Evidence on Hand

- Real catalog data (covers, titles, scores, seasons) once Phase 1 seeds it; landing visuals use real catalog covers only.
- Data attribution to AniList / MAL / AniDB / offline DB is required: on the landing page, in Settings and in the desktop sidebar (no site footer since 2026-12-01).
- None of these exist, so do not invent them: testimonials, user counts, press, ratings of the product itself, app-store badges.

## Product Principles

1. **The list is sacred.** Never lose or silently change a user's data; every auto action is undoable and every sync is previewed.
2. **Explain, don't nudge.** A recommendation without a reason doesn't ship; the cooldown is honest, never a dark pattern.
3. **One tap for the common case.** Progress +1 and status changes work from every card, with optimistic feedback.
4. **Covers lead, chrome recedes.** Color and personality come from the artwork, not the interface.
5. **Fast is a feature.** Perf budgets in `docs/plan/07-performance-quality.md` are product requirements.

## Accessibility & Inclusion

WCAG 2.2 AA in both themes, full keyboard support, visible focus rings, `aria-live` for progress and cooldown changes, 44 px touch targets, status shown with an icon or label (never color alone), `prefers-reduced-motion` respected. Native-script titles (Japanese) need a font fallback.
