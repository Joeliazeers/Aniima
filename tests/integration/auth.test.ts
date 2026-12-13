import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "@/config";
import { auth } from "@/server/auth/auth";
import { ensureUser } from "@/server/auth/seed";
import { db } from "@/server/db/client";

const BASE = "http://localhost:3000";
const PASSWORD = "lantern-violet-42";

beforeAll(() => {
  vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-test-secret-test-secret-00");
  vi.stubEnv("BETTER_AUTH_URL", BASE);
});

beforeEach(async () => {
  // DELETE, not TRUNCATE … CASCADE: that would also empty media for the catalog suites.
  await db().execute(sql`DELETE FROM "user"`);
  await db().execute(sql`TRUNCATE rate_limit`);
});

let ipCounter = 0;
/** Each test gets its own client IP, so the limiter's buckets never leak between tests. */
function newIp() {
  ipCounter += 1;
  return `203.0.113.${String(ipCounter)}`;
}

function post(path: string, body: unknown, ip: string, cookie?: string) {
  return auth().handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: BASE,
        "x-forwarded-for": ip,
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

const register = (body: unknown, ip = newIp()) =>
  post("/sign-up/email", body, ip);

async function userRows() {
  return db().execute<{
    username: string;
    email: string;
    display_name: string;
    role: string;
  }>(sql`select username, email, display_name, role from "user"`);
}

describe("auth (integration)", () => {
  it("registers with a username only: lowercased, synthetic email, role user, session cookie", async () => {
    const res = await register({ username: "Alice_1", password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("session_token");
    expect([...(await userRows())]).toEqual([
      {
        username: "alice_1",
        email: "alice_1@users.invalid",
        display_name: "alice_1",
        role: "user",
      },
    ]);
  });

  it("keeps an optional display name", async () => {
    await register({
      username: "bob",
      password: PASSWORD,
      displayName: "Bob B.",
    });
    expect((await userRows())[0]?.display_name).toBe("Bob B.");
  });

  it.each([
    ["a body that tries to set the role", { role: "admin" }],
    ["a reserved username", { username: "admin" }],
    ["a username with other characters", { username: "al.ice" }],
    ["a too-short password", { password: "short1" }],
    ["a common password", { password: "Password123" }],
  ])("refuses %s and creates nobody", async (_, override) => {
    const res = await register({
      username: "carol",
      password: PASSWORD,
      ...override,
    });
    expect(res.status).toBe(400);
    expect(await userRows()).toHaveLength(0);
  });

  it("names the field a sign-up error is about", async () => {
    const res = await register({ username: "admin", password: PASSWORD });
    expect(await res.json()).toMatchObject({
      field: "username",
      message: "That username is reserved.",
    });
  });

  it("refuses a taken username regardless of case", async () => {
    await register({ username: "dave", password: PASSWORD });
    const res = await register({ username: "DAVE", password: PASSWORD });
    expect(res.status).toBe(400);
    expect(await userRows()).toHaveLength(1);
  });

  it("signs in by username, and the session carries role and username", async () => {
    await register({ username: "erin", password: PASSWORD });
    const res = await post(
      "/sign-in/username",
      { username: "Erin", password: PASSWORD },
      newIp(),
    );
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie")?.split(";")[0];
    const session = await auth().api.getSession({
      headers: new Headers({ cookie: cookie ?? "" }),
    });
    expect(session?.user).toMatchObject({ username: "erin", role: "user" });
  });

  it("refuses renaming to a reserved username through update-user", async () => {
    const signUp = await register({ username: "ivan", password: PASSWORD });
    const cookie = signUp.headers.get("set-cookie")?.split(";")[0];
    const res = await post(
      "/update-user",
      { username: "admin" },
      newIp(),
      cookie,
    );
    expect(res.status).toBe(400);
    expect((await userRows())[0]?.username).toBe("ivan");
  });

  it.each([
    ["an image", { image: "https://evil.example/x.png" }],
    ["an unknown key", { email: "x@evil.example" }],
    ["an empty display name", { name: "   " }],
    [
      "a too-long display name",
      { name: "x".repeat(config.auth.displayNameMaxLength + 1) },
    ],
  ])("refuses update-user with %s", async (_, body) => {
    const signUp = await register({ username: "judy", password: PASSWORD });
    const cookie = signUp.headers.get("set-cookie")?.split(";")[0];
    const res = await post("/update-user", body, newIp(), cookie);
    expect(res.status).toBe(400);
    expect((await userRows())[0]).toMatchObject({
      username: "judy",
      display_name: "judy",
      email: "judy@users.invalid",
    });
  });

  it("update-user takes a trimmed display name and a new username", async () => {
    const signUp = await register({ username: "kim", password: PASSWORD });
    const cookie = signUp.headers.get("set-cookie")?.split(";")[0];
    const res = await post(
      "/update-user",
      { name: "  Kim K.  ", username: "kim_2" },
      newIp(),
      cookie,
    );
    expect(res.status).toBe(200);
    expect((await userRows())[0]).toMatchObject({
      username: "kim_2",
      display_name: "Kim K.",
    });
  });

  it("a disabled user's sign-in creates no session", async () => {
    await register({ username: "lena", password: PASSWORD });
    await db().execute(sql`DELETE FROM session`);
    await db().execute(sql`UPDATE "user" SET disabled_at = now()`);
    const res = await post(
      "/sign-in/username",
      { username: "lena", password: PASSWORD },
      newIp(),
    );
    expect(res.status).not.toBe(200);
    expect(res.headers.get("set-cookie") ?? "").not.toContain("session_token=");
    const [n] = await db().execute<{ n: number }>(
      sql`SELECT count(*)::int n FROM session`,
    );
    expect(n?.n).toBe(0);
  });

  it("rejects a wrong password with 401", async () => {
    await register({ username: "frank", password: PASSWORD });
    const res = await post(
      "/sign-in/username",
      { username: "frank", password: "wrong-password-1" },
      newIp(),
    );
    expect(res.status).toBe(401);
  });

  it("limits sign-in attempts per IP across usernames", async () => {
    const ip = newIp();
    const statuses: number[] = [];
    for (let i = 0; i <= config.auth.signInAttemptsPerMinute; i++) {
      const res = await post(
        "/sign-in/username",
        { username: `ghost${String(i)}`, password: PASSWORD },
        ip,
      );
      statuses.push(res.status);
    }
    expect(statuses.at(-1)).toBe(429);
    expect(statuses.slice(0, -1)).not.toContain(429);
  });

  it("keys the limiter on the proxy-appended address, not a client-written x-forwarded-for entry", async () => {
    const [real, other] = [newIp(), newIp()];
    const statuses: number[] = [];
    for (let i = 0; i <= config.auth.signInAttemptsPerMinute; i++) {
      const res = await post(
        "/sign-in/username",
        { username: `spoof${String(i)}`, password: PASSWORD },
        `198.51.100.${String(i + 1)}, ${real}`,
      );
      statuses.push(res.status);
    }
    expect(statuses.at(-1)).toBe(429);
    // Without trustedProxies a two-entry header resolves to no IP, and every client shares one bucket.
    const res = await post(
      "/sign-in/username",
      { username: "spoofother", password: PASSWORD },
      `198.51.100.1, ${other}`,
    );
    expect(res.status).toBe(401);
  });

  it("limits registrations per IP per hour", async () => {
    const ip = newIp();
    const statuses: number[] = [];
    for (let i = 0; i <= config.auth.registrationsPerHour; i++) {
      const res = await register(
        { username: `henry${String(i)}`, password: PASSWORD },
        ip,
      );
      statuses.push(res.status);
    }
    expect(statuses).toEqual([
      ...Array<number>(config.auth.registrationsPerHour).fill(200),
      429,
    ]);
  });

  describe("ensureUser (admin seed)", () => {
    const signIn = (username: string, password: string) =>
      post("/sign-in/username", { username, password }, newIp());

    it("creates an admin that Better Auth's sign-in accepts, even with a reserved name", async () => {
      await ensureUser({
        username: "admin",
        password: PASSWORD,
        role: "admin",
      });
      const res = await signIn("admin", PASSWORD);
      expect(res.status).toBe(200);
      expect((await userRows())[0]).toMatchObject({
        username: "admin",
        role: "admin",
        email: "admin@users.invalid",
      });
    });

    it("is idempotent: a re-run rotates the password and re-enables the account", async () => {
      await ensureUser({
        username: "admin",
        password: PASSWORD,
        role: "admin",
      });
      await db().execute(sql`UPDATE "user" SET disabled_at = now()`);
      await ensureUser({
        username: "admin",
        password: "rotated-password-0042",
        role: "admin",
      });
      expect(await userRows()).toHaveLength(1);
      expect((await signIn("admin", PASSWORD)).status).toBe(401);
      expect((await signIn("admin", "rotated-password-0042")).status).toBe(200);
      const [row] = await db().execute<{ disabled: boolean }>(
        sql`SELECT disabled_at IS NOT NULL AS disabled FROM "user"`,
      );
      expect(row?.disabled).toBe(false);
    });
  });
});
