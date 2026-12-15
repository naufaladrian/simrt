import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  afterAll,
  afterEach,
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
import { SESSION_COOKIE_NAME, createSession, getSession } from "@/lib/session";
import { normalizeIpForRateLimit } from "@/lib/client-ip";
import { requireTestDatabase } from "@/test/db";
import { loginAction, logoutAction } from "./actions";
import { hashPassword } from "./password";
import { hashRateLimitKey } from "./rate-limit";
import {
  auditLogs,
  groups,
  organizations,
  rateLimits,
  roles,
  sessions,
  users,
} from "./schema";
import { normalizeUsername } from "./validators";

const mocks = vi.hoisted(() => {
  const jar = new Map<string, string>();
  const state: {
    ip: string | null;
    failCookies: boolean;
    failCookieSet: boolean;
    failCookieDelete: boolean;
  } = {
    ip: "198.51.100.10",
    failCookies: false,
    failCookieSet: false,
    failCookieDelete: false,
  };

  return {
    jar,
    state,
    cookies: async () => ({
      get(name: string) {
        if (state.failCookies) {
          throw new Error("cookie rusak");
        }

        const value = jar.get(name);
        return value === undefined ? undefined : { name, value };
      },
      set(name: string, value: string) {
        if (state.failCookieSet) {
          throw new Error("cookie gagal disetel");
        }

        jar.set(name, value);
      },
      delete(name: string) {
        if (state.failCookieDelete) {
          throw new Error("cookie gagal dihapus");
        }

        jar.delete(name);
      },
    }),
    headers: async () => {
      const headerList = new Headers();

      if (state.ip !== null) {
        // Entri paling kiri dapat dipalsukan klien; IP tepercaya ada di kanan.
        headerList.set("x-forwarded-for", `203.0.113.99, ${state.ip}`);
      }

      return headerList;
    },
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
const INTERNAL_MESSAGE = "Terjadi kesalahan. Coba lagi.";
const PASSWORD = "KataSandi123";
const WRONG_PASSWORD = "SalahSekali123";

async function createAuditFailureTrigger(
  db: Database,
  functionName: string,
  action: string,
  entityId: string,
): Promise<void> {
  await db.execute(
    sql.raw(`
      CREATE FUNCTION ${functionName}() RETURNS trigger AS $$
      BEGIN
        IF NEW.action = '${action}' AND NEW.entity_id = '${entityId}' THEN
          RAISE EXCEPTION 'forced audit failure';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `),
  );
  await db.execute(
    sql.raw(
      `CREATE TRIGGER ${functionName} BEFORE INSERT ON audit_logs ` +
        `FOR EACH ROW EXECUTE FUNCTION ${functionName}();`,
    ),
  );
}

async function dropAuditFailureTrigger(
  db: Database,
  functionName: string,
): Promise<void> {
  await db.execute(
    sql.raw(`DROP TRIGGER IF EXISTS ${functionName} ON audit_logs;`),
  );
  await db.execute(
    sql.raw(`DROP FUNCTION IF EXISTS ${functionName}();`),
  );
}

describeWithDatabase("loginAction", () => {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
  const username = `uji-login-${suffix}`;
  const disabledUsername = `uji-off-${suffix}`;
  let connection: DatabaseConnection;
  let db: Database;
  let orgId: string;
  let groupId: string;
  let roleId: string;
  let userId: string;
  let disabledUserId: string;
  let ipCounter = 10;
  const trackedRateLimitKeys = new Set<string>();

  const nextIp = () => `198.51.100.${ipCounter++}`;

  const currentIp = (): string => {
    if (mocks.state.ip === null) {
      throw new Error("IP uji tidak tersedia.");
    }

    return mocks.state.ip;
  };

  const trackRateLimitKeys = (rawUsername: unknown, ip: string | null) => {
    const normalized = normalizeUsername(rawUsername) ?? "invalid";
    const address = ip === null ? "noip" : normalizeIpForRateLimit(ip);

    trackedRateLimitKeys.add(
      hashRateLimitKey(`login:pair:${normalized}:${address}`),
    );

    if (ip !== null) {
      trackedRateLimitKeys.add(hashRateLimitKey(`login:ip:${address}`));
    }

    trackedRateLimitKeys.add(hashRateLimitKey(`login:account:${normalized}`));
  };

  const attemptLogin = async (
    input: { username: string; password: string },
    ip: string | null = mocks.state.ip,
  ) => {
    mocks.state.ip = ip;
    trackRateLimitKeys(input.username, ip);
    return loginAction(input);
  };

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
    const [group] = await db.insert(groups)
      .values({ orgId, type: "ibu", name: "Ibu-ibu" })
      .returning({ id: groups.id });
    groupId = group.id;

    const [role] = await db
      .insert(roles)
      .values({ orgId, groupId, name: `Peran Uji ${suffix}` })
      .returning({ id: roles.id });
    roleId = role.id;

    const passwordHash = await hashPassword(PASSWORD);
    const inserted = await db
      .insert(users)
      .values([
        {
          orgId,
          groupId,
          roleId,
          username,
          name: "Pengguna Aktif",
          passwordHash,
          mustChangePassword: true,
        },
        {
          orgId,
          groupId,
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
    mocks.state.failCookies = false;
    mocks.state.failCookieSet = false;
    mocks.state.failCookieDelete = false;
    mocks.state.ip = nextIp();

    await db.delete(auditLogs).where(eq(auditLogs.orgId, orgId));
    await db
      .delete(sessions)
      .where(inArray(sessions.userId, [userId, disabledUserId]));
    await db
      .update(users)
      .set({ status: "active", lastLoginAt: null, archivedAt: null })
      .where(eq(users.id, userId));
    await db
      .update(users)
      .set({ status: "disabled" })
      .where(eq(users.id, disabledUserId));
  });

  afterEach(async () => {
    if (trackedRateLimitKeys.size > 0) {
      await db
        .delete(rateLimits)
        .where(inArray(rateLimits.key, [...trackedRateLimitKeys]));
      trackedRateLimitKeys.clear();
    }
  });

  afterAll(async () => {
    await db.delete(auditLogs).where(eq(auditLogs.orgId, orgId));
    await db
      .delete(sessions)
      .where(inArray(sessions.userId, [userId, disabledUserId]));
    await db
      .delete(users)
      .where(inArray(users.id, [userId, disabledUserId]));
    await db.delete(roles).where(eq(roles.id, roleId));
    await db.delete(groups).where(eq(groups.orgId, orgId));
    await db.delete(organizations).where(eq(organizations.id, orgId));
    setDatabaseForTests(undefined);
    await connection.pool.end();
  });

  it("berhasil masuk, menormalkan username, dan mencatat audit", async () => {
    const address = currentIp();
    const result = await attemptLogin({
      username: `  ${username.toUpperCase()}  `,
      password: PASSWORD,
    });

    expect(result).toEqual({
      ok: true,
      data: { mustChangePassword: true },
    });
    expect(mocks.jar.has(SESSION_COOKIE_NAME)).toBe(true);
    expect((await getSession())?.user).toMatchObject({ id: userId, orgId, groupId });

    const [user] = await db
      .select({ lastLoginAt: users.lastLoginAt })
      .from(users)
      .where(eq(users.id, userId));
    expect(user.lastLoginAt).not.toBeNull();

    const logs = await db
      .select({ action: auditLogs.action, metadata: auditLogs.metadata })
      .from(auditLogs)
      .where(eq(auditLogs.orgId, orgId));
    const successLog = logs.find((log) => log.action === "auth.login.success");
    expect(successLog?.metadata).toEqual({});

    // Hanya penghitung pasangan username+IP yang direset.
    const remainingKeys = await db
      .select({ key: rateLimits.key })
      .from(rateLimits)
      .where(
        inArray(rateLimits.key, [
          hashRateLimitKey(`login:pair:${username}:${address}`),
          hashRateLimitKey(`login:ip:${address}`),
          hashRateLimitKey(`login:account:${username}`),
        ]),
      );

    expect(remainingKeys.map((row) => row.key).sort()).toEqual(
      [
        hashRateLimitKey(`login:ip:${address}`),
        hashRateLimitKey(`login:account:${username}`),
      ].sort(),
    );
  });

  it("memberi pesan identik untuk tiga jenis kegagalan", async () => {
    const address = currentIp();
    const unknown = await attemptLogin({
      username: `tidak-ada-${suffix}`,
      password: PASSWORD,
    });
    const wrongPassword = await attemptLogin({
      username,
      password: WRONG_PASSWORD,
    });
    const disabled = await attemptLogin({
      username: disabledUsername,
      password: PASSWORD,
    });

    expect(unknown).toEqual({ ok: false, error: FAILURE_MESSAGE });
    expect(wrongPassword).toEqual({ ok: false, error: FAILURE_MESSAGE });
    expect(disabled).toEqual({ ok: false, error: FAILURE_MESSAGE });

    // Username yang tidak dikenal tidak menulis audit karena org_id tidak ada.
    const logs = await db
      .select({ action: auditLogs.action, metadata: auditLogs.metadata })
      .from(auditLogs)
      .where(eq(auditLogs.orgId, orgId));
    const failedLogs = logs.filter((log) => log.action === "auth.login.failed");

    expect(failedLogs).toHaveLength(2);
    expect(
      failedLogs.every((log) => Object.keys(log.metadata ?? {}).length === 0),
    ).toBe(true);

    const serialized = JSON.stringify(failedLogs);
    expect(serialized).not.toContain(username);
    expect(serialized).not.toContain(disabledUsername);
    expect(serialized).not.toContain(address);
  });

  it("menolak pengguna terarsip dengan pesan generik", async () => {
    await db
      .update(users)
      .set({ archivedAt: new Date() })
      .where(eq(users.id, userId));

    const result = await attemptLogin({ username, password: PASSWORD });

    expect(result).toEqual({ ok: false, error: FAILURE_MESSAGE });

    const rows = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, userId));
    expect(rows).toHaveLength(0);
  });

  it("tidak menyisakan sesi bila transaksi login gagal", async () => {
    const functionName = `fail_login_audit_${suffix}`;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await createAuditFailureTrigger(
      db,
      functionName,
      "auth.login.success",
      userId,
    );

    try {
      const result = await attemptLogin({ username, password: PASSWORD });

      expect(result).toEqual({
        ok: false,
        error: INTERNAL_MESSAGE,
        code: "INTERNAL",
      });

      const rows = await db
        .select({ id: sessions.id })
        .from(sessions)
        .where(eq(sessions.userId, userId));
      const [userRow] = await db
        .select({ lastLoginAt: users.lastLoginAt })
        .from(users)
        .where(eq(users.id, userId));

      expect(rows).toHaveLength(0);
      expect(userRow.lastLoginAt).toBeNull();
    } finally {
      errorSpy.mockRestore();
      await dropAuditFailureTrigger(db, functionName);
    }
  });

  it("menghapus sesi dan mengembalikan INTERNAL bila cookie gagal diatur", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.state.failCookieSet = true;

    try {
      const result = await attemptLogin({ username, password: PASSWORD });

      expect(result).toEqual({
        ok: false,
        error: INTERNAL_MESSAGE,
        code: "INTERNAL",
      });

      const rows = await db
        .select({ id: sessions.id })
        .from(sessions)
        .where(eq(sessions.userId, userId));

      expect(rows).toHaveLength(0);
      expect(mocks.jar.has(SESSION_COOKIE_NAME)).toBe(false);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("memberi pesan umum untuk username yang tidak valid", async () => {
    const invalidUsernames = [
      "",
      "   ",
      "ada spasi",
      "email@contoh.id",
      "a".repeat(31),
      "ñama",
    ];

    for (const invalidUsername of invalidUsernames) {
      const result = await attemptLogin(
        { username: invalidUsername, password: PASSWORD },
        nextIp(),
      );
      expect(result).toEqual({ ok: false, error: FAILURE_MESSAGE });
    }

    const failedLogs = await db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(and(eq(auditLogs.orgId, orgId), eq(auditLogs.action, "auth.login.failed")));
    expect(failedLogs).toHaveLength(0);
  });

  it("memblokir setelah 5 kegagalan kombinasi username dan IP", async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const result = await attemptLogin({
        username,
        password: WRONG_PASSWORD,
      });
      expect(result).toEqual({ ok: false, error: FAILURE_MESSAGE });
    }

    const blocked = await attemptLogin({ username, password: PASSWORD });

    expect(blocked).toEqual({ ok: false, error: BLOCKED_MESSAGE });
  });

  it("memblokir setelah 20 kegagalan dari satu IP", async () => {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const result = await attemptLogin({
        username: `tidak-ada-${attempt}-${suffix}`,
        password: WRONG_PASSWORD,
      });
      expect(result).toEqual({ ok: false, error: FAILURE_MESSAGE });
    }

    const blocked = await attemptLogin({
      username: `tidak-ada-lain-${suffix}`,
      password: WRONG_PASSWORD,
    });

    expect(blocked).toEqual({ ok: false, error: BLOCKED_MESSAGE });
  });

  it("memblokir setelah 30 percobaan untuk satu username dari banyak IP", async () => {
    const targetUsername = `batas-akun-${suffix}`;

    for (let attempt = 0; attempt < 30; attempt += 1) {
      const result = await attemptLogin(
        { username: targetUsername, password: WRONG_PASSWORD },
        nextIp(),
      );
      expect(result).toEqual({ ok: false, error: FAILURE_MESSAGE });
    }

    const blocked = await attemptLogin(
      { username: targetUsername, password: PASSWORD },
      nextIp(),
    );

    expect(blocked).toEqual({ ok: false, error: BLOCKED_MESSAGE });
  });

  it("kegagalan tanpa IP untuk satu username tidak memblokir username lain", async () => {
    const targetUsername = `tanpa-ip-a-${suffix}`;
    const otherUsername = `tanpa-ip-b-${suffix}`;

    for (let attempt = 0; attempt < 6; attempt += 1) {
      await attemptLogin(
        { username: targetUsername, password: WRONG_PASSWORD },
        null,
      );
    }

    const target = await attemptLogin(
      { username: targetUsername, password: PASSWORD },
      null,
    );
    expect(target).toEqual({ ok: false, error: BLOCKED_MESSAGE });

    // Sebelumnya kegagalan tanpa IP memakai satu bucket global 'noip' sehingga
    // username lain ikut terblokir. Sekarang hanya pasangan username-nya.
    const other = await attemptLogin(
      { username: otherUsername, password: WRONG_PASSWORD },
      null,
    );
    expect(other).toEqual({ ok: false, error: FAILURE_MESSAGE });
  });

  it("mereset penghitung kegagalan kombinasi setelah berhasil masuk", async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await attemptLogin({ username, password: WRONG_PASSWORD });
    }

    const success = await attemptLogin({ username, password: PASSWORD });
    expect(success.ok).toBe(true);

    // Bila penghitung tidak direset, kegagalan berikutnya langsung memblokir.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const result = await attemptLogin({
        username,
        password: WRONG_PASSWORD,
      });
      expect(result).toEqual({ ok: false, error: FAILURE_MESSAGE });
    }
  });

  it("menyembunyikan error internal tanpa membocorkan input", async () => {
    const secretUsername = `rahasia-${suffix}`;
    const secretPassword = "KataSandiRahasia123";
    const originalTrustedProxyCount = process.env.TRUSTED_PROXY_COUNT;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    process.env.TRUSTED_PROXY_COUNT = "-1";

    try {
      const result = await attemptLogin({
        username: secretUsername,
        password: secretPassword,
      });

      expect(result).toEqual({
        ok: false,
        error: INTERNAL_MESSAGE,
        code: "INTERNAL",
      });

      const logged = errorSpy.mock.calls.flat().join(" ");
      expect(logged).not.toContain(secretUsername);
      expect(logged).not.toContain(secretPassword);
      expect(logged).not.toContain("198.51.100");
    } finally {
      if (originalTrustedProxyCount === undefined) {
        delete process.env.TRUSTED_PROXY_COUNT;
      } else {
        process.env.TRUSTED_PROXY_COUNT = originalTrustedProxyCount;
      }
      errorSpy.mockRestore();
    }
  });

  it("logout menghapus sesi dan menulis audit dalam satu transaksi", async () => {
    await createSession(userId);

    const result = await logoutAction();

    expect(result).toEqual({ ok: true });

    const rows = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, userId));
    const logs = await db
      .select({ action: auditLogs.action, userId: auditLogs.userId })
      .from(auditLogs)
      .where(eq(auditLogs.orgId, orgId));
    const logoutLog = logs.find((log) => log.action === "auth.logout");

    expect(rows).toHaveLength(0);
    expect(logoutLog?.userId).toBe(userId);
    expect(mocks.jar.has(SESSION_COOKIE_NAME)).toBe(false);
  });

  it("tidak menghapus sesi bila audit logout gagal", async () => {
    const functionName = `fail_logout_audit_${suffix}`;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await createSession(userId);
    await createAuditFailureTrigger(db, functionName, "auth.logout", userId);

    try {
      const result = await logoutAction();

      expect(result).toEqual({
        ok: false,
        error: INTERNAL_MESSAGE,
        code: "INTERNAL",
      });

      const rows = await db
        .select({ id: sessions.id })
        .from(sessions)
        .where(eq(sessions.userId, userId));

      expect(rows).toHaveLength(1);
      expect(mocks.jar.has(SESSION_COOKIE_NAME)).toBe(true);
    } finally {
      errorSpy.mockRestore();
      await dropAuditFailureTrigger(db, functionName);
    }
  });

  it("logout tetap berhasil bila cookie gagal dihapus", async () => {
    await createSession(userId);
    mocks.state.failCookieDelete = true;

    const result = await logoutAction();

    expect(result).toEqual({ ok: true });

    const rows = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, userId));

    expect(rows).toHaveLength(0);
  });

  it("logoutAction menyembunyikan error internal", async () => {
    mocks.state.failCookies = true;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await logoutAction();

      expect(result).toEqual({
        ok: false,
        error: INTERNAL_MESSAGE,
        code: "INTERNAL",
      });

      const logged = errorSpy.mock.calls.flat().join(" ");
      expect(logged).not.toContain("cookie rusak");
    } finally {
      mocks.state.failCookies = false;
      errorSpy.mockRestore();
    }
  });
});
