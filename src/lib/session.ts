import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, type Database, type DbTransaction } from "@/db";
import { sessions, users } from "@/db/schema";

type DbExecutor = Database | DbTransaction;

export const SESSION_COOKIE_NAME =
  process.env.NODE_ENV === "production"
    ? "__Host-simrt_session"
    : "simrt_session";

const SESSION_DURATION_MS = 14 * 24 * 60 * 60 * 1000;
const RENEW_THRESHOLD_MS = 7 * 24 * 60 * 60 * 1000;
const ABSOLUTE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const TOKEN_BYTES = 32;

export type SessionUser = {
  id: string;
  orgId: string;
  roleId: string;
  username: string;
  name: string;
  mustChangePassword: boolean;
};

export type Session = {
  sessionId: string;
  user: SessionUser;
};

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function cookieOptions(expires: Date) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    expires,
  };
}

export type InsertedSession = {
  token: string;
  expiresAt: Date;
};

export async function insertSession(
  tx: DbExecutor,
  userId: string,
  orgId: string,
): Promise<InsertedSession> {
  // Yang disimpan di database hanya digest SHA-256; token mentah ada di cookie.
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  await tx.insert(sessions).values({
    id: hashToken(token),
    userId,
    orgId,
    expiresAt,
  });

  return { token, expiresAt };
}

export async function setSessionCookie(
  token: string,
  expiresAt: Date,
): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, cookieOptions(expiresAt));
}

export async function createSession(userId: string): Promise<void> {
  const db = getDb();
  const [user] = await db
    .select({ orgId: users.orgId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) {
    throw new Error("Pengguna tidak ditemukan.");
  }

  const session = await insertSession(db, userId, user.orgId);
  await setSessionCookie(session.token, session.expiresAt);
}

export async function getSession(): Promise<Session | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (!token) {
    return null;
  }

  const sessionId = hashToken(token);
  const db = getDb();
  const [row] = await db
    .select({
      sessionId: sessions.id,
      expiresAt: sessions.expiresAt,
      sessionCreatedAt: sessions.createdAt,
      id: users.id,
      orgId: users.orgId,
      roleId: users.roleId,
      username: users.username,
      name: users.name,
      mustChangePassword: users.mustChangePassword,
      status: users.status,
      passwordChangedAt: users.passwordChangedAt,
    })
    .from(sessions)
    .innerJoin(
      users,
      and(eq(sessions.userId, users.id), eq(sessions.orgId, users.orgId)),
    )
    .where(eq(sessions.id, sessionId))
    .limit(1);

  if (!row) {
    return null;
  }

  const now = Date.now();
  const absoluteExpiresAt = row.sessionCreatedAt.getTime() + ABSOLUTE_MAX_AGE_MS;

  if (
    row.expiresAt.getTime() <= now ||
    now >= absoluteExpiresAt ||
    (row.passwordChangedAt &&
      row.sessionCreatedAt.getTime() < row.passwordChangedAt.getTime())
  ) {
    await db.delete(sessions).where(eq(sessions.id, sessionId));
    return null;
  }

  if (row.status !== "active") {
    return null;
  }

  // Sesi bergulir: perpanjang saat sisa waktunya kurang dari 7 hari, tetapi
  // tidak boleh melewati batas umur absolut sejak sesi dibuat.
  if (row.expiresAt.getTime() - now < RENEW_THRESHOLD_MS) {
    const nextExpiresAt = Math.min(
      now + SESSION_DURATION_MS,
      absoluteExpiresAt,
    );

    if (nextExpiresAt > row.expiresAt.getTime()) {
      const expiresAt = new Date(nextExpiresAt);
      await db
        .update(sessions)
        .set({ expiresAt })
        .where(eq(sessions.id, sessionId));

      try {
        cookieStore.set(SESSION_COOKIE_NAME, token, cookieOptions(expiresAt));
      } catch {
        // getSession juga dipanggil saat render Server Component, ketika cookie
        // belum boleh diubah. Masa berlaku di database tetap diperpanjang.
      }
    }
  }

  return {
    sessionId: row.sessionId,
    user: {
      id: row.id,
      orgId: row.orgId,
      roleId: row.roleId,
      username: row.username,
      name: row.name,
      mustChangePassword: row.mustChangePassword,
    },
  };
}

export async function requireSession(): Promise<Session> {
  const session = await getSession();

  if (!session) {
    redirect("/masuk");
  }

  return session;
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (token) {
    await getDb()
      .delete(sessions)
      .where(eq(sessions.id, hashToken(token)));
  }

  try {
    cookieStore.delete(SESSION_COOKIE_NAME);
  } catch {
    // Sama seperti perpanjangan: cookie hanya dapat diubah di Server Action.
  }
}

export async function destroyAllSessions(
  userId: string,
  exceptSessionId?: string,
): Promise<void> {
  const condition = exceptSessionId
    ? and(eq(sessions.userId, userId), ne(sessions.id, exceptSessionId))
    : eq(sessions.userId, userId);

  await getDb().delete(sessions).where(condition);
}
