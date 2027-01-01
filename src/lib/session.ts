import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb, type Database, type DbTransaction } from "@/db";
import { sessions, users } from "@/db/schema";

type DbExecutor = Database | DbTransaction;

export const SESSION_COOKIE_NAME =
  process.env.NODE_ENV === "production"
    ? "__Host-simrt_session"
    : "simrt_session";

const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
const ABSOLUTE_MAX_AGE_MS = SESSION_DURATION_MS;
const TOKEN_BYTES = 32;

export type SessionUser = {
  id: string;
  orgId: string;
  groupId: string;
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
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + SESSION_DURATION_MS);

  await tx.insert(sessions).values({
    id: hashToken(token),
    userId,
    orgId,
    expiresAt,
    createdAt,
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

export async function getSessionToken(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

/**
 * Menghapus baris sesi berdasarkan token mentah. Dipakai untuk pembersihan
 * setelah commit, misalnya ketika cookie gagal diatur.
 */
export async function deleteSessionByToken(
  token: string,
  executor: DbExecutor = getDb(),
): Promise<void> {
  await executor.delete(sessions).where(eq(sessions.id, hashToken(token)));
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

// Aksi yang mengubah data atau mengakhiri sesi selalu membaca status terbaru.
export async function getFreshSession(): Promise<Session | null> {
  const token = await getSessionToken();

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
      groupId: users.groupId,
      roleId: users.roleId,
      username: users.username,
      name: users.name,
      mustChangePassword: users.mustChangePassword,
      status: users.status,
      archivedAt: users.archivedAt,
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

  if (row.status !== "active" || row.archivedAt !== null) {
    return null;
  }

  return {
    sessionId: row.sessionId,
    user: {
      id: row.id,
      orgId: row.orgId,
      groupId: row.groupId,
      roleId: row.roleId,
      username: row.username,
      name: row.name,
      mustChangePassword: row.mustChangePassword,
    },
  };
}

// Layout dan halaman berbagi pembacaan sesi dalam satu render.
export const getSession = cache(getFreshSession);

export async function requireSession(): Promise<Session> {
  const session = await getSession();

  if (!session) {
    redirect("/masuk");
  }

  return session;
}

export async function destroySession(): Promise<void> {
  const token = await getSessionToken();

  if (token) {
    await deleteSessionByToken(token);
  }

  try {
    await clearSessionCookie();
  } catch {
    // Cookie hanya dapat diubah di Server Action.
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
