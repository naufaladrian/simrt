import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setDatabaseForTests } from "@/db";
import {
  createDatabase,
  type Database,
  type DatabaseConnection,
} from "@/db/client";
import { requireTestDatabase } from "@/test/db";
import {
  createSession,
  destroyAllSessions,
  destroySession,
  getFreshSession,
  getSession,
  SESSION_COOKIE_NAME,
} from "@/lib/session";
import { groups, organizations, roles, sessions, users } from "@/modules/auth/schema";

const mocks = vi.hoisted(() => {
  const jar = new Map<string, string>();
  const options = new Map<string, Record<string, unknown>>();

  return {
    jar,
    options,
    cookies: async () => ({
      get(name: string) {
        const value = jar.get(name);
        return value === undefined ? undefined : { name, value };
      },
      set(name: string, value: string, opts?: Record<string, unknown>) {
        jar.set(name, value);
        if (opts) {
          options.set(name, opts);
        }
      },
      delete(name: string) {
        jar.delete(name);
        options.delete(name);
      },
    }),
  };
});

vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));

// Test yang membutuhkan database hanya berjalan bila TEST_DATABASE_URL diisi.
const testDatabaseUrl = requireTestDatabase();
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

describeWithDatabase("sesi", () => {
  const suffix = randomUUID();
  const username = `uji-sesi-${suffix}`;
  let connection: DatabaseConnection;
  let db: Database;
  let orgId: string;
  let groupId: string;
  let roleId: string;
  let userId: string;

  beforeAll(async () => {
    connection = createDatabase(testDatabaseUrl as string);
    setDatabaseForTests(connection);
    db = connection.db;

    const [org] = await db
      .insert(organizations)
      .values({
        name: "RT Uji Sesi",
        slug: `uji-sesi-${suffix}`,
        rt: "001",
        rw: "001",
      })
      .returning({ id: organizations.id });
    orgId = org.id;
    const [group] = await db.insert(groups)
      .values({ orgId, type: "bapak", name: "Bapak-bapak" })
      .returning({ id: groups.id });
    groupId = group.id;

    const [role] = await db
      .insert(roles)
      .values({ orgId, groupId, name: `Peran Uji ${suffix}` })
      .returning({ id: roles.id });
    roleId = role.id;

    const [user] = await db
      .insert(users)
      .values({
        orgId,
        groupId,
        roleId,
        username,
        name: "Pengguna Uji",
        passwordHash: "hash-fiktif",
      })
      .returning({ id: users.id });
    userId = user.id;
  });

  beforeEach(async () => {
    mocks.jar.clear();
    mocks.options.clear();
    await db.delete(sessions).where(eq(sessions.userId, userId));
    await db
      .update(users)
      .set({ status: "active", passwordChangedAt: null, archivedAt: null })
      .where(eq(users.id, userId));
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, userId));
    await db.delete(users).where(eq(users.id, userId));
    await db.delete(roles).where(eq(roles.id, roleId));
    await db.delete(groups).where(eq(groups.orgId, orgId));
    await db.delete(organizations).where(eq(organizations.id, orgId));
    setDatabaseForTests(undefined);
    await connection.pool.end();
  });

  it("membuat sesi dan mengembalikan data pengguna", async () => {
    await createSession(userId);

    expect(mocks.jar.get(SESSION_COOKIE_NAME)).toBeTruthy();
    expect(mocks.options.get(SESSION_COOKIE_NAME)).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: false,
    });

    const session = await getSession();

    expect(session?.user).toMatchObject({
      groupId,
      id: userId,
      orgId,
      username,
      name: "Pengguna Uji",
      mustChangePassword: false,
    });

    const [row] = await db
      .select({ createdAt: sessions.createdAt, expiresAt: sessions.expiresAt })
      .from(sessions)
      .where(eq(sessions.userId, userId))
      .limit(1);
    expect(row.expiresAt.getTime() - row.createdAt.getTime()).toBe(
      30 * 24 * 60 * 60 * 1000,
    );
  });

  it("hanya menyimpan digest SHA-256 token, bukan token mentah", async () => {
    await createSession(userId);
    const token = mocks.jar.get(SESSION_COOKIE_NAME) as string;

    const rows = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, userId));
    const ids = rows.map((row) => row.id);

    expect(ids).toContain(hashToken(token));
    expect(ids).not.toContain(token);
  });

  it("menolak sesi yang sudah kedaluwarsa", async () => {
    await createSession(userId);
    const token = mocks.jar.get(SESSION_COOKIE_NAME) as string;
    const sessionId = hashToken(token);

    await db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() - 1_000) })
      .where(eq(sessions.id, sessionId));

    expect(await getSession()).toBeNull();
  });

  it("tidak memperpanjang sesi saat getSession dipanggil", async () => {
    await createSession(userId);
    const token = mocks.jar.get(SESSION_COOKIE_NAME) as string;
    const sessionId = hashToken(token);
    const fixedExpiry = new Date(Date.now() + 6 * 24 * 60 * 60 * 1000);

    await db
      .update(sessions)
      .set({ expiresAt: fixedExpiry })
      .where(eq(sessions.id, sessionId));

    expect(await getSession()).not.toBeNull();

    const [row] = await db
      .select({ expiresAt: sessions.expiresAt })
      .from(sessions)
      .where(eq(sessions.id, sessionId));

    expect(
      Math.abs(row.expiresAt.getTime() - fixedExpiry.getTime()),
    ).toBeLessThan(1_000);
  });

  it("menghapus sesi saat destroySession dipanggil", async () => {
    await createSession(userId);
    const token = mocks.jar.get(SESSION_COOKIE_NAME) as string;

    expect(await getSession()).not.toBeNull();

    await destroySession();

    expect(await getSession()).toBeNull();
    expect(mocks.jar.has(SESSION_COOKIE_NAME)).toBe(false);

    mocks.jar.set(SESSION_COOKIE_NAME, token);
    expect(await getFreshSession()).toBeNull();

    const rows = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.id, hashToken(token)));
    expect(rows).toHaveLength(0);
  });

  it("destroyAllSessions mematikan sesi lain dan menyisakan sesi terkecuali", async () => {
    await createSession(userId);
    const firstId = hashToken(mocks.jar.get(SESSION_COOKIE_NAME) as string);

    await createSession(userId);
    const secondToken = mocks.jar.get(SESSION_COOKIE_NAME) as string;
    const secondId = hashToken(secondToken);

    expect(firstId).not.toBe(secondId);

    await destroyAllSessions(userId, secondId);

    const remaining = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, userId));

    expect(remaining.map((row) => row.id)).toEqual([secondId]);
    expect((await getSession())?.user.id).toBe(userId);

    await destroyAllSessions(userId);
    const afterAllDestroyed = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, userId));
    expect(afterAllDestroyed).toHaveLength(0);
  });

  it("menolak sesi milik pengguna nonaktif", async () => {
    await createSession(userId);

    await db
      .update(users)
      .set({ status: "disabled" })
      .where(eq(users.id, userId));

    expect(await getSession()).toBeNull();
  });

  it("menolak sesi milik pengguna terarsip", async () => {
    await createSession(userId);

    await db
      .update(users)
      .set({ archivedAt: new Date() })
      .where(eq(users.id, userId));

    expect(await getSession()).toBeNull();
  });

  it("menolak sesi yang dibuat sebelum password diubah", async () => {
    await createSession(userId);
    const token = mocks.jar.get(SESSION_COOKIE_NAME) as string;
    const sessionId = hashToken(token);

    await db
      .update(sessions)
      .set({ createdAt: new Date(Date.now() - 60_000) })
      .where(eq(sessions.id, sessionId));
    await db
      .update(users)
      .set({ passwordChangedAt: new Date() })
      .where(eq(users.id, userId));

    expect(await getSession()).toBeNull();
  });

  it("menolak sesi yang melewati batas umur absolut", async () => {
    await createSession(userId);
    const token = mocks.jar.get(SESSION_COOKIE_NAME) as string;
    const sessionId = hashToken(token);

    await db
      .update(sessions)
      .set({
        createdAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000),
        expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      })
      .where(eq(sessions.id, sessionId));

    expect(await getSession()).toBeNull();
  });

  it("memakai nama dan atribut cookie __Host- di production", async () => {
    const original = process.env.NODE_ENV;
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
    try {
      const jar = new Map<string, string>();
      const options = new Map<string, Record<string, unknown>>();
      const cookies = async () => ({
        get(name: string) {
          const value = jar.get(name);
          return value === undefined ? undefined : { name, value };
        },
        set(name: string, value: string, opts?: Record<string, unknown>) {
          jar.set(name, value);
          if (opts) options.set(name, opts);
        },
        delete(name: string) {
          jar.delete(name);
        },
      });

      vi.doMock("next/headers", () => ({ cookies }));
      vi.doMock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));

      const sessionModule = await import("@/lib/session");
      expect(sessionModule.SESSION_COOKIE_NAME).toBe("__Host-simrt_session");
      await sessionModule.createSession(userId);

      expect(options.get("__Host-simrt_session")).toMatchObject({
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: true,
      });
      expect(options.get("__Host-simrt_session")).not.toHaveProperty("domain");
    } finally {
      vi.stubEnv("NODE_ENV", original ?? "test");
      vi.resetModules();
      vi.doMock("next/headers", () => ({ cookies: mocks.cookies }));
      vi.doMock("next/navigation", () => ({
        redirect: (url: string) => { throw new Error(`redirect:${url}`); },
      }));
    }
  });
});
