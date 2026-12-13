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
  getSession,
  SESSION_COOKIE_NAME,
} from "@/lib/session";
import { organizations, roles, sessions, users } from "@/modules/auth/schema";

const mocks = vi.hoisted(() => {
  const jar = new Map<string, string>();

  return {
    jar,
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

    const [role] = await db
      .insert(roles)
      .values({ orgId, name: `Peran Uji ${suffix}` })
      .returning({ id: roles.id });
    roleId = role.id;

    const [user] = await db
      .insert(users)
      .values({
        orgId,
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
    await db.delete(sessions).where(eq(sessions.userId, userId));
    await db.update(users).set({ status: "active" }).where(eq(users.id, userId));
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, userId));
    await db.delete(users).where(eq(users.id, userId));
    await db.delete(roles).where(eq(roles.id, roleId));
    await db.delete(organizations).where(eq(organizations.id, orgId));
    setDatabaseForTests(undefined);
    await connection.pool.end();
  });

  it("membuat sesi dan mengembalikan data pengguna", async () => {
    await createSession(userId);

    expect(mocks.jar.get(SESSION_COOKIE_NAME)).toBeTruthy();

    const session = await getSession();

    expect(session?.user).toMatchObject({
      id: userId,
      orgId,
      username,
      name: "Pengguna Uji",
      mustChangePassword: false,
    });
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

  it("memperpanjang sesi yang tersisa kurang dari 7 hari", async () => {
    await createSession(userId);
    const token = mocks.jar.get(SESSION_COOKIE_NAME) as string;
    const sessionId = hashToken(token);
    const almostExpired = new Date(Date.now() + 6 * 24 * 60 * 60 * 1000);

    await db
      .update(sessions)
      .set({ expiresAt: almostExpired })
      .where(eq(sessions.id, sessionId));

    expect(await getSession()).not.toBeNull();

    const [row] = await db
      .select({ expiresAt: sessions.expiresAt })
      .from(sessions)
      .where(eq(sessions.id, sessionId));

    expect(row.expiresAt.getTime()).toBeGreaterThan(
      Date.now() + 13 * 24 * 60 * 60 * 1000,
    );
  });

  it("menghapus sesi saat destroySession dipanggil", async () => {
    await createSession(userId);
    const token = mocks.jar.get(SESSION_COOKIE_NAME) as string;

    expect(await getSession()).not.toBeNull();

    await destroySession();

    expect(await getSession()).toBeNull();
    expect(mocks.jar.has(SESSION_COOKIE_NAME)).toBe(false);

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
});
