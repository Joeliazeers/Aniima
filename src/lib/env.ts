import { z } from "zod";
import { config } from "@/config";

// Grows per phase: add a variable here when the code that reads it lands (list: docs/plan/01-architecture.md).
const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

// Only the worker calls providers (docs/plan/01), so only it needs their settings.
const workerEnvSchema = envSchema.extend({
  ANILIST_RPM: z.coerce.number().int().positive(),
  MAL_CLIENT_ID: z.string().min(1),
});

// Only web (and the admin seed) runs Better Auth; the worker never needs its secret.
const authEnvSchema = envSchema.extend({
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }),
});

// Only scripts/seed-admin.ts (and seed:dev) read the admin's credentials (docs/plan/04 §4.2).
const adminSeedEnvSchema = envSchema.extend({
  ADMIN_USERNAME: z.string().min(1),
  ADMIN_PASSWORD: z.string().min(config.auth.adminPasswordMinLength),
});

const AES_KEY_BYTES = 32;

// MAL linking (docs/plan/03, "Linking"): web exchanges the code, the worker refreshes; both encrypt tokens.
const malEnvSchema = envSchema.extend({
  MAL_CLIENT_ID: z.string().min(1),
  // A MAL "web" app has a secret, an "other" app has none: empty means none.
  MAL_CLIENT_SECRET: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  MAL_REDIRECT_URI: z.url({ protocol: /^https?$/ }),
  /** `openssl rand -base64 32`: the AES-256-GCM key for tokens at rest (02, mal_link). */
  TOKEN_ENCRYPTION_KEY: z
    .string()
    .transform((v) => Buffer.from(v, "base64"))
    .refine((key) => key.length === AES_KEY_BYTES, {
      message: "TOKEN_ENCRYPTION_KEY must be 32 bytes, base64",
    }),
});

// Where the desktop installer and latest.json live (docs/plan/10 "Packaging and release"). Unset = no releases served.
const desktopEnvSchema = z.object({
  DESKTOP_RELEASE_DIR: z
    .string()
    .optional()
    .transform((v) => v || undefined),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  return envSchema.parse(source);
}

let cached: Env | undefined;

/** Parsed on first call, not at import, so `next build` can load modules without runtime secrets. */
export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}

/** Just NODE_ENV: build-time code (prerendered pages) must not need DATABASE_URL to ask "is this prod?". */
export function nodeEnv(): Env["NODE_ENV"] {
  return envSchema.shape.NODE_ENV.parse(process.env.NODE_ENV);
}

let cachedWorker: z.infer<typeof workerEnvSchema> | undefined;

/** env() plus the provider settings; the worker calls it at boot so a missing one fails there. */
export function workerEnv() {
  cachedWorker ??= workerEnvSchema.parse(process.env);
  return cachedWorker;
}

let cachedAuth: z.infer<typeof authEnvSchema> | undefined;

/** env() plus Better Auth's secret and public URL, parsed on the first auth call. */
export function authEnv() {
  cachedAuth ??= authEnvSchema.parse(process.env);
  return cachedAuth;
}

/** env() plus the admin's username and password; only the seed scripts call it. */
export function adminSeedEnv() {
  return adminSeedEnvSchema.parse(process.env);
}

let cachedMal: z.infer<typeof malEnvSchema> | undefined;

/** env() plus the MAL app and the token key; the worker calls it at boot, web on the first link. */
export function malEnv() {
  cachedMal ??= malEnvSchema.parse(process.env);
  return cachedMal;
}

/** The release directory, or undefined where none is mounted (dev, tests). */
export function desktopReleaseDir(): string | undefined {
  return desktopEnvSchema.parse(process.env).DESKTOP_RELEASE_DIR;
}
