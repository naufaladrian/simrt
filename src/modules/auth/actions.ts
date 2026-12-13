"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { getDb } from "@/db";
import { auditLogs, users } from "@/db/schema";
import { createSession, destroySession, getSession } from "@/lib/session";
import { hashPassword, verifyPassword } from "./password";
import { checkRateLimit, recordFailure, resetRateLimit } from "./rate-limit";
import { loginSchema } from "./validators";

const LOGIN_FAILURE_MESSAGE = "Username atau password salah";
const TOO_MANY_ATTEMPTS_MESSAGE =
  "Terlalu banyak percobaan. Coba lagi beberapa menit lagi.";

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const PAIR_LIMIT = {
  max: 5,
  windowMs: FIFTEEN_MINUTES,
  blockMs: FIFTEEN_MINUTES,
};
const IP_LIMIT = {
  max: 20,
  windowMs: FIFTEEN_MINUTES,
  blockMs: FIFTEEN_MINUTES,
};

// Dibuat sekali saat modul dimuat agar username yang tidak ada tetap melewati
// verifikasi dengan biaya waktu yang serupa.
const dummyPasswordHash = hashPassword("simrt-timing-equalizer");

export type LoginResult =
  | { ok: true; data: { mustChangePassword: boolean } }
  | { ok: false; error: string };

function pairKey(username: string, ip: string): string {
  return `login:pair:${username}:${ip}`;
}

function ipKey(ip: string): string {
  return `login:ip:${ip}`;
}

async function getClientIp(): Promise<string> {
  const headerList = await headers();
  const forwardedFor = headerList.get("x-forwarded-for");
  const first = forwardedFor?.split(",")[0]?.trim();

  return first || "unknown";
}

export async function loginAction(input: {
  username: string;
  password: string;
}): Promise<LoginResult> {
  const parsed = loginSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: LOGIN_FAILURE_MESSAGE };
  }

  const { username, password } = parsed.data;
  const ip = await getClientIp();
  const combinedKey = pairKey(username, ip);
  const addressKey = ipKey(ip);

  const [combined, address] = await Promise.all([
    checkRateLimit(combinedKey, PAIR_LIMIT),
    checkRateLimit(addressKey, IP_LIMIT),
  ]);

  if (combined.blocked || address.blocked) {
    return { ok: false, error: TOO_MANY_ATTEMPTS_MESSAGE };
  }

  const db = getDb();
  const [user] = await db
    .select({
      id: users.id,
      orgId: users.orgId,
      passwordHash: users.passwordHash,
      status: users.status,
      mustChangePassword: users.mustChangePassword,
    })
    .from(users)
    .where(eq(users.username, username))
    .limit(1);

  let passwordMatches = false;

  if (user) {
    passwordMatches = await verifyPassword(user.passwordHash, password);
  } else {
    // Tetap verifikasi terhadap hash dummy agar waktu respons tidak membocorkan
    // apakah username terdaftar.
    await verifyPassword(await dummyPasswordHash, password);
  }

  if (!user || !passwordMatches || user.status !== "active") {
    await recordFailure(combinedKey, PAIR_LIMIT);
    await recordFailure(addressKey, IP_LIMIT);

    // audit_logs mewajibkan org_id, jadi hanya dicatat bila pengguna ditemukan.
    if (user) {
      await db.insert(auditLogs).values({
        orgId: user.orgId,
        userId: user.id,
        action: "auth.login.failed",
        module: "auth",
        entityType: "user",
        entityId: user.id,
        metadata: { ip, username },
      });
    }

    return { ok: false, error: LOGIN_FAILURE_MESSAGE };
  }

  await resetRateLimit(combinedKey);
  await createSession(user.id);
  await db
    .update(users)
    .set({ lastLoginAt: new Date() })
    .where(eq(users.id, user.id));
  await db.insert(auditLogs).values({
    orgId: user.orgId,
    userId: user.id,
    action: "auth.login.success",
    module: "auth",
    entityType: "user",
    entityId: user.id,
    metadata: { ip },
  });

  return { ok: true, data: { mustChangePassword: user.mustChangePassword } };
}

export async function logoutAction(): Promise<{ ok: true }> {
  const session = await getSession();

  await destroySession();

  if (session) {
    await getDb().insert(auditLogs).values({
      orgId: session.user.orgId,
      userId: session.user.id,
      action: "auth.logout",
      module: "auth",
      entityType: "user",
      entityId: session.user.id,
      metadata: {},
    });
  }

  return { ok: true };
}
