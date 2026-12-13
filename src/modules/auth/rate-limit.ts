import "server-only";

import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { rateLimits } from "@/db/schema";

export type RateLimitOptions = {
  max: number;
  windowMs: number;
  blockMs: number;
};

export type RateLimitStatus = {
  blocked: boolean;
  retryAfterMs: number;
};

/**
 * Membaca status blokir tanpa mengubah penghitung. Kegagalan dicatat lewat
 * recordFailure agar jendela waktu dan blokir dihitung di satu tempat.
 */
export async function checkRateLimit(
  key: string,
  options: RateLimitOptions,
): Promise<RateLimitStatus> {
  const [row] = await getDb()
    .select({ blockedUntil: rateLimits.blockedUntil })
    .from(rateLimits)
    .where(eq(rateLimits.key, key))
    .limit(1);

  const now = Date.now();
  const blockedUntil = row?.blockedUntil?.getTime() ?? 0;

  if (blockedUntil > now) {
    return {
      blocked: true,
      retryAfterMs: Math.min(blockedUntil - now, options.blockMs),
    };
  }

  return { blocked: false, retryAfterMs: 0 };
}

/**
 * Mencatat satu kegagalan di dalam transaksi agar penghitung tidak balapan
 * antarproses. Jendela waktu yang sudah lewat memulai penghitungan baru.
 */
export async function recordFailure(
  key: string,
  options: RateLimitOptions,
): Promise<void> {
  const db = getDb();
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .insert(rateLimits)
      .values({ key, count: 0, windowStart: now })
      .onConflictDoNothing();

    const [row] = await tx
      .select()
      .from(rateLimits)
      .where(eq(rateLimits.key, key))
      .for("update")
      .limit(1);

    if (!row) {
      return;
    }

    const windowExpired =
      row.windowStart.getTime() + options.windowMs <= now.getTime();
    const count = windowExpired ? 1 : row.count + 1;
    const windowStart = windowExpired ? now : row.windowStart;
    const blockedUntil =
      count >= options.max ? new Date(now.getTime() + options.blockMs) : null;

    await tx
      .update(rateLimits)
      .set({ count, windowStart, blockedUntil })
      .where(eq(rateLimits.key, key));
  });
}

export async function resetRateLimit(key: string): Promise<void> {
  await getDb().delete(rateLimits).where(eq(rateLimits.key, key));
}
