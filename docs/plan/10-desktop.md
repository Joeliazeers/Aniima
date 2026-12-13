# 10 — Desktop shell (Windows first)

Status: **D1-D2 built; D4 packaging built 2026-11-07 (installer tested, not yet released).** Roadmap: 09 "Phase D".

## Decision

A **Tauri 2 remote shell**: a native Windows window (WebView2) that loads the production web app over HTTPS (the Tailscale Funnel URL). The web app is not rewritten, not bundled and not forked.

| Rejected | Why |
|---|---|
| Next static export | The app needs a server: Server Actions, route handlers, cookie sessions, `requireUser()` in RSC, `proxy.ts`, `use cache` over Postgres |
| Bundle Next + DB inside the app | Ships `DATABASE_URL`, `BETTER_AUTH_SECRET`, `TOKEN_ENCRYPTION_KEY` to every PC; the data is multi-user and lives on the home server; business logic would exist twice |
| Electron | Its strength (a local Node runtime) is unused; ~150 MB installer vs ~5-10 MB; WebView2 already ships with Win10/11 |
| PWA only | No installer, tray, single-instance or global shortcut. Stays available as the fallback (`app/manifest.ts` exists) |

Consequences: web stays fully functional; every normal `deploy.sh` updates the desktop UI too; the shell is re-released only when native code changes. The shell needs the server reachable: no offline mode (FuturePlan #15 is separate).

## Architecture

```
Tauri window (WebView2) ──HTTPS──▶ Funnel ──▶ Next.js (unchanged)
   │ bootstrap/index.html (splash, offline/retry) → navigate to APP_URL
   └ IPC: only window controls (+ notifications in D3), allowed for the prod origin only
```

- **No Rust command touches data.** No fs, shell, http or clipboard plugin. Auth, uploads (`<input type=file>`), downloads (`Content-Disposition`), MAL OAuth and the YouTube embed work as in a browser.
- `APP_URL` is a build-time value in the shell config, never hard-coded in web code. Dev shell points at `http://localhost:3000`. Single source: `build.rs` reads it from `capabilities/remote.json` `remote.urls[0]` (`https://host:port/*`), so the loaded origin and the IPC-allowed origin cannot drift. External links open through `tauri_plugin_opener::open_url` from Rust only (http/https/mailto); the page gets no opener permission.
- Build runs from **Windows PowerShell** (`cargo tauri`), not WSL: `node_modules` on `/mnt/c` is installed from WSL, and cross-compiling is fragile.

### Capability (minimal)

`capabilities/remote.json` lists the prod origin (and the dev origin in dev builds only) under `remote.urls`, with window permissions only: minimize, toggle maximize, close, start dragging, set fullscreen, plus `internal-toggle-maximize` (Tauri's double-click on `data-tauri-drag-region`) and the read-only `is-maximized` / `is-fullscreen`. History is done in JS. D3 may add `notification:default`. Never: `fs`, `shell`, `http`, `process`, `opener` for arbitrary URLs. Reason: the CSP still allows `'unsafe-inline'` (07), so an XSS on the origin could call whatever is granted.

### Navigation policy (`on_navigation` + new-window handler)

| Target | Behaviour |
|---|---|
| `APP_URL` origin | stays in the window |
| `https://myanimelist.net` | stays in the window (OAuth link flow; the callback returns to `/api/mal/callback`) |
| anything else, and every `target=_blank` / `window.open` (Watch On, trailer link, admin) | opened in the default browser |
| `https://www.youtube-nocookie.com` | iframe only (CSP `frame-src`), never navigated |

### Offline / unreachable server

`bootstrap/index.html` is the window's first page. It probes `APP_URL/api/health` (200 = go). On failure it shows a designed error state with **Retry** and the last error; it never shows the WebView2 error page. The page carries its own 40px drag bar with Minimize and Close (the window has no native frame, and this is exactly when the app's title bar is missing). A mid-session loss of the server shows the same page: `server_loss.rs` listens to WebView2's `NavigationCompleted` and, for the app origin only, sends the window back to the bootstrap page (`?lost=1`) on a connection-class failure (WebView2 web error status 6-13) or a 502/503/504 document; a cancelled navigation, `window.stop()` or a 4xx page is not a loss. The probe reads `/api/health`'s real status: the route answers CORS for `config.desktop.shellOrigins` (the bootstrap's Tauri origins). A database outage (503 `unavailable`) counts as down; a stalled worker (503 `degraded`, decided 2026-12-01) does not, since pages still render, and only the uptime monitor should page on it. A Funnel 502 carries no CORS header and fails the fetch. Windows only; WebKit has no equivalent hook yet.

### CSP

Add `connect-src 'self' ipc: http://ipc.localhost` to `next.config.ts`. Without it Tauri falls back to postMessage IPC with a warning. Harmless for browsers. This is the only web-code change the shell needs outside the desktop components.

## Shell detection (client side)

A tiny inline script in `<head>` (same mechanism as next-themes) sets `document.documentElement.dataset.shell = "desktop"` when `window.__TAURI_INTERNALS__` exists, before first paint. Not `headers()`/User-Agent: reading them would make the root layout dynamic and break the static shell / `cacheComponents`. All desktop layout is CSS keyed on `[data-shell="desktop"]` plus client components in `src/components/desktop/` that render nothing elsewhere. `@tauri-apps/api` is imported dynamically, only inside the shell. The web build is unchanged. Built (D2): the server half `DesktopChrome` passes the session to the client `DesktopShell`; before hydration CSS already hides the web chrome and reserves the bar (40px) and, when `[data-tab-bar]` is present (signed in), the sidebar width, so nothing shifts. Ctrl+K: `SearchPalette` answers only while its trigger is visible, so the hidden web header's copy stays silent.

## Layout (shell only)

```
┌───────────────────────────────────────────────────────────┐
│ ◀ ▶  aniima        [ Search… Ctrl+K ]      (theme)  ─ □ ✕ │ 40 px title bar, draggable
├───────────┬───────────────────────────────────────────────┤
│ Home      │                                               │
│ Browse    │      existing pages, no footer                │
│ My List   │      (dense table stays the List default)     │
│ Discover• │                                               │
│ ───────── │                                               │
│ Profile · Settings · Admin (admins) · data attribution    │
│ «  Ctrl+B collapses to a 56 px icon rail                  │
└───────────┴───────────────────────────────────────────────┘
```

- The title bar replaces `SiteHeader` in the shell; Back/Forward are mandatory (no browser chrome). Double-click maximizes. Follows the theme.
- The sidebar reuses the tab-bar icons and `RecReadyDot`. Collapsed state is remembered per machine (localStorage, try/catch).
- Guests (login/register/landing) get the title bar without the sidebar; the bar then carries Browse · Log in · Sign up.
- Account (decided 2026-11-06): the sidebar's bottom row is `@handle`, opening the existing account menu (Profile, Settings, Admin, Log out). In the 56px rail it is the avatar alone; the data sources become an (i) menu.
- Title-bar controls are 32-40px tall, not 44 (DESIGN.md's 44 Rule): the bar is 40px and the window is pointer-first; every target clears WCAG 2.5.8's 24px.
- `SiteFooter` and `TabBar` are hidden in the shell. **The AniList/MAL/AniDB/offline-DB attribution (PRODUCT.md, required) moves to the bottom of the sidebar** (a visible "Data sources" entry listing all four plus the ODbL notice), so the requirement is still met.
- Window: min 960×640, size/position remembered (window-state plugin), single instance, F11 fullscreen.
- Windows 11 Snap Layouts are lost with custom controls (Win+Z still works); evaluate a restore plugin in D2.

### Keyboard

Existing: Ctrl+K (palette), Ctrl+Z (list undo). New in the shell: Ctrl+1-4 Home/Browse/List/Discover, Alt+←/→ back/forward, Ctrl+, Settings, Ctrl+B sidebar, Ctrl+R reload, F11 fullscreen. Must not fire while an input has focus unless it is a modifier combo.

### Desktop interactions

- Right-click on a media card opens a `Menu` built from `CardActions` (status, +1, open, copy link). The default WebView2 context menu is off except in text inputs. Built (D2): the card's own More menu opens at the pointer (`Menu`'s `contextMenuOn`); the keyboard Menu key opens it at the More button. +1 / Open / Copy link render only in the shell.
- Chrome text is not selectable; content text is.
- Existing pages are **not** redesigned in this phase (already dense at ≥1024 px). `/impeccable shape` before building the chrome; `critique → audit → polish` after.

## Native features

| Feature | Decision |
|---|---|
| Custom title bar + controls, window-state, single-instance, min size | v1 (D1-D2) |
| External links in the default browser; offline/retry page | v1 (D1) |
| File dialogs | free: `<input type=file>` and downloads are native in WebView2 |
| Auto-update (signed updater plugin, `latest.json` served from the Funnel origin) | D4 |
| Native notifications (MAL import/sync done, rec ready), small tray with optional close-to-tray | D3, only if wanted |
| Global shortcut (focus window + search) | optional |
| Autostart, app menu, clipboard plugin, deep links | not planned (no real benefit) |

## Folder layout

```
desktop/
  bootstrap/index.html
  src-tauri/{Cargo.toml, tauri.conf.json, capabilities/remote.json, icons/, src/{main,lib}.rs}
src/components/desktop/        # title-bar, sidebar, shell-bridge, shortcuts
```
`desktop/` is ignored by knip, eslint, prettier and the Docker build context.

## Packaging and release

- Prereqs (Windows): `winget install Rustlang.Rustup` and VS 2022 Build Tools ("Desktop development with C++"). WebView2 is already present on Win10/11.
- NSIS installer (per-user), identifier e.g. `app.aniima.desktop`, version in `tauri.conf.json` independent from `package.json`.
- Icon: **square 1024×1024 RGBA** source `icons/app-icon.png`, rendered from `icons/source.svg` (the purple tile of `APP_ICON_DRAFT.png`, redrawn as a vector because the draft is 1536×1024 RGB and its tiles ~137 px). `cargo tauri icon` generates the set.
- Release files live on the server in `DESKTOP_RELEASE_HOST_DIR`, served by `GET /desktop/<file>` (allow-list in `config.desktop.releaseFile`): `latest.json`, the installer and its `.sig`. No image rebuild per release. The updater endpoint must be on the app origin (`build.rs` asserts it, and the bootstrap CSP `connect-src`). Procedure: runbook "Rilis desktop".
- Updater signing key lives **outside the repo** (`%USERPROFILE%\.tauri\`); only the public key is committed. The updater runs in Rust at start-up; the page gets no updater permission. Never commit the key.
- Update flow (decided 2026-12-01): at start-up the shell checks `latest.json` and **downloads** a new signed version in the background, then shows a native dialog (`tauri-plugin-dialog`, Rust-side only) "Restart now / Later". Install + restart happens only on "Restart now"; "Later" drops the download and the next launch offers it again. No silent install: a restart mid-session would lose unsaved form state.
- No code-signing certificate: SmartScreen warns. Acceptable for owner + friends; revisit before public sign-up.
- The WebView2 profile (`%LOCALAPPDATA%\<identifier>`) keeps the session cookie and survives uninstall; document how to clear it.

## Risks

1. Remote-origin IPC: keep the capability to window controls; review it at every added permission (security-auditor before D4).
2. macOS/Linux later: WKWebView/WebKitGTK differ (YouTube embed, traffic lights), macOS needs notarization. Windows first, nothing here blocks them.
3. The shell depends on `BETTER_AUTH_URL`/Funnel staying stable; a URL change needs a new shell release (or a redirect at the old origin).
4. Cookie `Secure`/HSTS behave as in a browser; dev shell on `http://localhost:3000` is a dev-only origin.

## Verification (per step)

`pnpm check` stays green and web e2e unchanged. Shell: install, log in, restart (session kept), MAL link round-trip, XML upload, export download, external link goes to the browser, server stopped shows the retry page, uninstall. A Playwright project emulates the shell by setting `data-shell` to test the chrome (D2).
