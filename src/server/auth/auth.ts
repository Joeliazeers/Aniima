import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { username } from "better-auth/plugins";
import { config } from "@/config";
import { authEnv } from "@/lib/env";
import type { z } from "zod";
import {
  registerSchema,
  signUpBody,
  updateUserSchema,
  usernameSchema,
} from "./credentials";
import { authDatabase, isUserDisabled } from "./repo";

const HOUR_SECONDS = 60 * 60;
const DAY_SECONDS = 24 * HOUR_SECONDS;
const SIGN_UP_PATH = "/sign-up/email";
const UPDATE_USER_PATH = "/update-user";

function badRequest(error: z.ZodError, fallback: string): never {
  const issue = error.issues[0];
  // `field` lets the form put the message under the input it is about (plan 06, Forms).
  throw new APIError("BAD_REQUEST", {
    message: issue?.message ?? fallback,
    field: issue?.path[0],
  });
}

/**
 * Sign-up and update-user: swap the client's body for the validated one (unknown keys refused). The
 * reserved-username rule lives here, not in the plugin's usernameValidator: sign-in runs that too, and
 * the seeded admin signs in with a reserved name.
 */
function beforeAuthEndpoint(path: string, body: unknown) {
  if (path === SIGN_UP_PATH) {
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) badRequest(parsed.error, "Invalid sign-up.");
    return { context: { body: signUpBody(parsed.data) } };
  }
  if (path === UPDATE_USER_PATH) {
    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) badRequest(parsed.error, "Invalid update.");
    return { context: { body: parsed.data } };
  }
  return undefined;
}

function createAuth() {
  const { BETTER_AUTH_SECRET, BETTER_AUTH_URL } = authEnv();
  return betterAuth({
    secret: BETTER_AUTH_SECRET,
    baseURL: BETTER_AUTH_URL,
    trustedOrigins: [`https://${config.auth.proxyHost}`],
    database: authDatabase(),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: config.auth.passwordMinLength,
    },
    user: {
      additionalFields: {
        // input: false — a sign-up or update-user body naming these is rejected outright.
        role: {
          type: ["user", "admin"],
          input: false,
          defaultValue: "user",
        },
        disabledAt: { type: "date", input: false, required: false },
      },
    },
    databaseHooks: {
      // A disabled account gets no new session (sign-in included); guards also refuse existing ones.
      session: {
        create: {
          before: async (session) =>
            (await isUserDisabled(session.userId)) ? false : undefined,
        },
      },
    },
    session: {
      expiresIn: config.auth.sessionDays * DAY_SECONDS,
      updateAge: config.auth.sessionRefreshHours * HOUR_SECONDS,
    },
    // Built-in limiter, keyed per IP + path (04 §4.1). It only runs on HTTP requests to /api/auth,
    // which is why the forms post there instead of going through a server action.
    advanced: {
      ipAddress: { trustedProxies: [...config.auth.trustedProxies] },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: {
        "/sign-in/*": { window: 60, max: config.auth.signInAttemptsPerMinute },
        "/sign-up/*": {
          window: HOUR_SECONDS,
          max: config.auth.registrationsPerHour,
        },
      },
    },
    plugins: [
      username({
        minUsernameLength: config.auth.usernameMinLength,
        maxUsernameLength: config.auth.usernameMaxLength,
        usernameValidator: (u) => usernameSchema.safeParse(u).success,
        validationOrder: { username: "post-normalization" },
        displayUsername: false,
      }),
    ],
    hooks: {
      // Registration rules plus the synthetic email, decided on the server so no client can skip them.
      before: createAuthMiddleware((ctx) =>
        Promise.resolve(beforeAuthEndpoint(ctx.path, ctx.body)),
      ),
    },
  });
}

let instance: ReturnType<typeof createAuth> | undefined;

/** Built on first use, like db(), so `next build` never needs the auth secret. */
export function auth() {
  instance ??= createAuth();
  return instance;
}

export type SessionUser = ReturnType<typeof auth>["$Infer"]["Session"]["user"];
