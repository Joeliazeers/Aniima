#!/usr/bin/env sh
# `next build` the way the Docker image runs it: no .env, no shell env. A page whose prerender
# needs DATABASE_URL or a secret then fails here, in `pnpm check`, not in the image build.
# __NEXT_PROCESSED_ENV is Next's private "env files already loaded" flag (@next/env 16.3); it is
# the only way to skip .env in place. Verified with a probe page that throws on DATABASE_URL.
set -eu
exec env -i PATH="$PATH" HOME="$HOME" NEXT_TELEMETRY_DISABLED=1 __NEXT_PROCESSED_ENV=1 next build
