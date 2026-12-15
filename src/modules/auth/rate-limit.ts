import "server-only";

import { createHash } from "node:crypto";
import { eq, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { rateLimits } from "@/db/schema";

export type RateLimitOptions = {
  max: number;
  windowMs: number;
  blockMs: number;
};

export type ConsumeAttemptResult = {
  allowed: boolean;
  retryAfterMs: number;
};

const CLEANUP_PROBABILITY = 0.01;

function sqlInterval(milliseconds: number) {
  return sql`(${milliseconds} * interval '1 millisecond')`;
}

export function hashRateLimitKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/**
 * Menghapus baris yang sudah kedaluwarsa. Dipanggil sesekali agar tabel tidak
 * tumbuh tanpa batas tanpa menambah biaya pada setiap percobaan.
 */
export async function cleanupExpiredRateLimits(): Promise<void> {
  await getDb()
    .delete(rateLimits)
    .where(lt(rateLimits.expiresAt, new Date()));
}

/**
 * Mengonsumsi satu percobaan secara atomik. Satu pernyataan SQL menaikkan
 * penghitung, memulai ulang jendela yang sudah lewat, dan menetapkan blokir
 * ketika batas terlampaui sehingga percobaan paralel tidak bisa lolos.
 */
export async function consumeAttempt(
  key: string,
  options: RateLimitOptions,
): Promise<ConsumeAttemptResult> {
  const db = getDb();

  if (Math.random() < CLEANUP_PROBABILITY) {
    await cleanupExpiredRateLimits();
  }

  const windowInterval = sqlInterval(options.windowMs);
  const blockInterval = sqlInterval(options.blockMs);
  const hashedKey = hashRateLimitKey(key);

  const result = await db.execute<{ retry_after_ms: number }>(sql`
    insert into rate_limits (key, count, window_start, blocked_until, expires_at)
    values (
      ${hashedKey},
      1,
      now(),
      null,
      now() + ${windowInterval}
    )
    on conflict (key) do update set
      count = case
        when rate_limits.blocked_until > now() then rate_limits.count
        when rate_limits.window_start + ${windowInterval} <= now() then 1
        else rate_limits.count + 1
      end,
      window_start = case
        when rate_limits.blocked_until > now() then rate_limits.window_start
        when rate_limits.window_start + ${windowInterval} <= now() then now()
        else rate_limits.window_start
      end,
      blocked_until = case
        when rate_limits.blocked_until > now() then rate_limits.blocked_until
        when rate_limits.window_start + ${windowInterval} <= now() then null
        when rate_limits.count + 1 > ${options.max}
          then now() + ${blockInterval}
        else null
      end,
      expires_at = greatest(
        (
          case
            when rate_limits.blocked_until > now() then rate_limits.window_start
            when rate_limits.window_start + ${windowInterval} <= now()
              then now()
            else rate_limits.window_start
          end
        ) + ${windowInterval},
        case
          when rate_limits.blocked_until > now()
            then rate_limits.blocked_until
          when rate_limits.window_start + ${windowInterval} <= now()
            then null
          when rate_limits.count + 1 > ${options.max}
            then now() + ${blockInterval}
          else null
        end
      )
    returning coalesce(
      greatest(
        ceil(extract(epoch from (blocked_until - now())) * 1000),
        0
      ),
      0
    )::int as retry_after_ms
  `);

  const retryAfterMs = Math.max(
    0,
    Number(result.rows[0]?.retry_after_ms ?? 0),
  );

  return { allowed: retryAfterMs === 0, retryAfterMs };
}

export async function resetRateLimit(key: string): Promise<void> {
  await getDb()
    .delete(rateLimits)
    .where(eq(rateLimits.key, hashRateLimitKey(key)));
}
