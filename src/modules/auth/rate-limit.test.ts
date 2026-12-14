import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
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
import { requireTestDatabase } from "@/test/db";
import {
  cleanupExpiredRateLimits,
  consumeAttempt,
  hashRateLimitKey,
  resetRateLimit,
  type RateLimitOptions,
} from "./rate-limit";
import { rateLimits } from "./schema";

const testDatabaseUrl = requireTestDatabase();
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

const OPTIONS: RateLimitOptions = {
  max: 5,
  windowMs: 60_000,
  blockMs: 60_000,
};

describeWithDatabase("consumeAttempt", () => {
  const createdKeys: string[] = [];
  let connection: DatabaseConnection;
  let db: Database;

  beforeAll(() => {
    connection = createDatabase(testDatabaseUrl as string);
    setDatabaseForTests(connection);
    db = connection.db;
  });

  afterEach(async () => {
    for (const key of createdKeys) {
      await resetRateLimit(key);
    }
    createdKeys.length = 0;
  });

  afterAll(async () => {
    await cleanupExpiredRateLimits();
    setDatabaseForTests(undefined);
    await connection.pool.end();
  });

  it("hanya mengizinkan lima dari dua puluh percobaan paralel", async () => {
    const key = `uji:paralel:${randomUUID()}`;
    createdKeys.push(key);

    const results = await Promise.all(
      Array.from({ length: 20 }, () => consumeAttempt(key, OPTIONS)),
    );

    expect(results.filter((result) => result.allowed)).toHaveLength(5);
    expect(results.filter((result) => !result.allowed)).toHaveLength(15);
    expect(
      results
        .filter((result) => !result.allowed)
        .every((result) => result.retryAfterMs > 0),
    ).toBe(true);
  });

  it("menyimpan key sebagai hash tanpa username atau IP mentah", async () => {
    const rawKey = `login:pair:rahasia-${randomUUID()}:203.0.113.10`;
    createdKeys.push(rawKey);

    const result = await consumeAttempt(rawKey, OPTIONS);
    expect(result.allowed).toBe(true);

    const hash = hashRateLimitKey(rawKey);
    const [row] = await db
      .select({ key: rateLimits.key })
      .from(rateLimits)
      .where(eq(rateLimits.key, hash));

    expect(row?.key).toBe(hash);
    expect(row?.key).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.key).not.toContain("rahasia");
    expect(row?.key).not.toContain("203.0.113.10");
  });

  it("menghapus baris kedaluwarsa saat pembersihan berjalan", async () => {
    const expiredKey = hashRateLimitKey(`uji:kedaluwarsa:${randomUUID()}`);
    const key = `uji:pembersihan:${randomUUID()}`;
    createdKeys.push(key);

    await db.insert(rateLimits).values({
      key: expiredKey,
      count: 1,
      windowStart: new Date(Date.now() - 60_000),
      expiresAt: new Date(Date.now() - 1_000),
    });

    const random = vi.spyOn(Math, "random").mockReturnValue(0);

    try {
      await consumeAttempt(key, OPTIONS);
    } finally {
      random.mockRestore();
    }

    const rows = await db
      .select({ key: rateLimits.key })
      .from(rateLimits)
      .where(eq(rateLimits.key, expiredKey));

    expect(rows).toHaveLength(0);
  });

  it("mengisi blocked_until setelah batas dan expires_at mengikuti blokir", async () => {
    const key = `uji:blokir:${randomUUID()}`;
    createdKeys.push(key);

    for (let attempt = 0; attempt < 6; attempt += 1) {
      await consumeAttempt(key, OPTIONS);
    }

    const [row] = await db
      .select({
        count: rateLimits.count,
        blockedUntil: rateLimits.blockedUntil,
        expiresAt: rateLimits.expiresAt,
      })
      .from(rateLimits)
      .where(eq(rateLimits.key, hashRateLimitKey(key)));

    expect(row.count).toBe(6);
    expect(row.blockedUntil).not.toBeNull();
    expect(row.expiresAt.getTime()).toBeGreaterThanOrEqual(
      row.blockedUntil?.getTime() ?? 0,
    );
  });

  it("memulai jendela baru setelah jendela lama lewat", async () => {
    const key = `uji:jendela:${randomUUID()}`;
    createdKeys.push(key);

    await db.insert(rateLimits).values({
      key: hashRateLimitKey(key),
      count: OPTIONS.max,
      windowStart: new Date(Date.now() - 2 * OPTIONS.windowMs),
      expiresAt: new Date(Date.now() - OPTIONS.windowMs),
    });

    const result = await consumeAttempt(key, OPTIONS);

    const [row] = await db
      .select({
        count: rateLimits.count,
        blockedUntil: rateLimits.blockedUntil,
      })
      .from(rateLimits)
      .where(eq(rateLimits.key, hashRateLimitKey(key)));

    expect(result.allowed).toBe(true);
    expect(row.count).toBe(1);
    expect(row.blockedUntil).toBeNull();
  });
});
