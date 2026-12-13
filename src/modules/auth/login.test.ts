import { randomUUID } from "node:crypto";
import { eq, inArray, like } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { setDatabaseForTests } from "@/db";
import {
  createDatabase,
  type Database,
  type DatabaseConnection,
} from "@/db/client";
import { SESSION_COOKIE_NAME } from "@/lib/session";
import { requireTestDatabase } from "@/test/db";
import { loginAction } from "./actions";
import { hashPassword } from "./password";
import {
  auditLogs,
  organizations,
  rateLimits,
  roles,
  sessions,
  users,
} from "./schema";

const mocks = vi.hoisted(() => {
  const jar = new Map<string, string>();
  const state = { ip: "198.51.100.1" };

  return {
    jar,
    state,
    cookies: async () => ({
      get(name: string) {
        const value = jar.get(name);
        return value === undefined ? undefined : { name, value };
      },
      set(name: string, value: string) {
        jar.set(name, value);
      },
      delete(name: string) {
        jar.delete(name);
      },
    }),
    headers: async () =>
      new Headers({ "x-forwarded-for": `${state.ip}, 203.0.113.1` }),
  };
});

vi.mock("next/headers", () => ({
  cookies: mocks.cookies,
  headers: mocks.headers,
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));

// Test yang membutuhkan database hanya berjalan bila TEST_DATABASE_URL diisi.
const testDatabaseUrl = requireTestDatabase();
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

const FAILURE_MESSAGE = "Username atau password salah";
const BLOCKED_MESSAGE =
  "Terlalu banyak percobaan. Coba lagi beberapa menit lagi.";
const PASSWORD = "KataSandi123";
const WRONG_PASSWORD = "SalahSekali123";

describeWithDatabase("loginAction", () => {
  const suffix = randomUUID();
  const username = `uji-login-${suffix}`;
  const disabledUsername = `uji-login-nonaktif-${suffix}`;
  let connection: DatabaseConnection;
  let db: Database;
  let orgId: string;
  let roleId: string;
  let userId: string;
  let disabledUserId: string;
  let ipCounter = 1;

  const nextIp = () => `198.51.100.${ipCounter++}-${suffix}`;

  beforeAll(async () => {
    connection = createDatabase(testDatabaseUrl as string);
    setDatabaseForTests(connection);
    db = connection.db;

    const [org] = await db
      .insert(organizations)
      .values({
        name: "RT Uji Login",
        slug: `uji-login-${suffix}`,
        rt: "001",
        rw: "001",
      })
      .returning({ id: organizations.id });
    orgId = org.id;

    const [role] = await db
      .insert(roles)
      .values({ orgId, name: `Peran Uji ${suffix}` })
      .returning({ id: roles.id });
    roleId = role.id;

    const passwordHash = await hashPassword(PASSWORD);
    const inserted = await db
      .insert(users)
      .values([
        {
          orgId,
          roleId,
          username,
          name: "Pengguna Aktif",
          passwordHash,
          mustChangePassword: true,
        },
        {
          orgId,
          roleId,
          username: disabledUsername,
          name: "Pengguna Nonaktif",
          passwordHash,
          status: "disabled",
        },
      ])
      .returning({ id: users.id });

    userId = inserted[0].id;
    disabledUserId = inserted[1].id;
  });

  beforeEach(async () => {
    mocks.jar.clear();
    mocks.state.ip = nextIp();

    await db.delete(auditLogs).where(eq(auditLogs.orgId, orgId));
    await db
      .delete(sessions)
      .where(inArray(sessions.userId, [userId, disabledUserId]));
    await db
      .update(users)
      .set({ status: "active", lastLoginAt: null })
      .where(eq(users.id, userId));
    await db
      .update(users)
      .set({ status: "disabled" })
      .where(eq(users.id, disabledUserId));
  });

  afterAll(async () => {
    await db.delete(rateLimits).where(like(rateLimits.key, "login:%"));
    await db.delete(auditLogs).where(eq(auditLogs.orgId, orgId));
    await db
      .delete(sessions)
      .where(inArray(sessions.userId, [userId, disabledUserId]));
    await db
      .delete(users)
      .where(inArray(users.id, [userId, disabledUserId]));
    await db.delete(roles).where(eq(roles.id, roleId));
    await db.delete(organizations).where(eq(organizations.id, orgId));
    setDatabaseForTests(undefined);
    await connection.pool.end();
  });

  it("berhasil masuk, menormalkan username, dan mencatat audit", async () => {
    const result = await loginAction({
      username: `  ${username.toUpperCase()}  `,
      password: PASSWORD,
    });

    expect(result).toEqual({
      ok: true,
      data: { mustChangePassword: true },
    });
    expect(mocks.jar.has(SESSION_COOKIE_NAME)).toBe(true);

    const [user] = await db
      .select({ lastLoginAt: users.lastLoginAt })
      .from(users)
      .where(eq(users.id, userId));
    expect(user.lastLoginAt).not.toBeNull();

    const logs = await db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(eq(auditLogs.orgId, orgId));
    expect(logs.map((log) => log.action)).toContain("auth.login.success");
  });

  it("memberi pesan identik untuk tiga jenis kegagalan", async () => {
    const unknown = await loginAction({
      username: `tidak-ada-${suffix}`,
      password: PASSWORD,
    });
    const wrongPassword = await loginAction({
      username,
      password: WRONG_PASSWORD,
    });
    const disabled = await loginAction({
      username: disabledUsername,
      password: PASSWORD,
    });

    expect(unknown).toEqual({ ok: false, error: FAILURE_MESSAGE });
    expect(wrongPassword).toEqual({ ok: false, error: FAILURE_MESSAGE });
    expect(disabled).toEqual({ ok: false, error: FAILURE_MESSAGE });

    // Username yang tidak dikenal tidak menulis audit karena org_id tidak ada.
    const logs = await db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(eq(auditLogs.orgId, orgId));
    expect(logs.filter((log) => log.action === "auth.login.failed")).toHaveLength(
      2,
    );
  });

  it("memblokir setelah 5 kegagalan kombinasi username dan IP", async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const result = await loginAction({
        username,
        password: WRONG_PASSWORD,
      });
      expect(result).toEqual({ ok: false, error: FAILURE_MESSAGE });
    }

    const blocked = await loginAction({ username, password: PASSWORD });

    expect(blocked).toEqual({ ok: false, error: BLOCKED_MESSAGE });
  });

  it("memblokir setelah 20 kegagalan dari satu IP", async () => {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const result = await loginAction({
        username: `tidak-ada-${attempt}-${suffix}`,
        password: WRONG_PASSWORD,
      });
      expect(result).toEqual({ ok: false, error: FAILURE_MESSAGE });
    }

    const blocked = await loginAction({
      username: `tidak-ada-lain-${suffix}`,
      password: WRONG_PASSWORD,
    });

    expect(blocked).toEqual({ ok: false, error: BLOCKED_MESSAGE });
  });

  it("mereset penghitung kegagalan kombinasi setelah berhasil masuk", async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await loginAction({ username, password: WRONG_PASSWORD });
    }

    const success = await loginAction({ username, password: PASSWORD });
    expect(success.ok).toBe(true);

    // Bila penghitung tidak direset, kegagalan berikutnya langsung memblokir.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const result = await loginAction({
        username,
        password: WRONG_PASSWORD,
      });
      expect(result).toEqual({ ok: false, error: FAILURE_MESSAGE });
    }
  });
});
