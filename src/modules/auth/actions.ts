"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import type { ZodError } from "zod";
import { getDb } from "@/db";
import { auditLogs, users } from "@/db/schema";
import { getClientIp, normalizeIpForRateLimit } from "@/lib/client-ip";
import type { ActionResult } from "@/lib/errors";
import {
  createSession,
  destroySession,
  getSession,
  setSessionCookie,
} from "@/lib/session";
import { hashPassword, verifyPassword } from "./password";
import { consumeAttempt, resetRateLimit } from "./rate-limit";
import {
  registerOrganization,
  registerOrganizationSchema,
} from "./register";
import { loginSchema, normalizeUsername } from "./validators";

const LOGIN_FAILURE_MESSAGE = "Username atau password salah";
const TOO_MANY_ATTEMPTS_MESSAGE =
  "Terlalu banyak percobaan. Coba lagi beberapa menit lagi.";
const INTERNAL_ERROR_MESSAGE = "Terjadi kesalahan. Coba lagi.";

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const SIXTY_MINUTES = 60 * 60 * 1000;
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
const ACCOUNT_LIMIT = {
  max: 30,
  windowMs: SIXTY_MINUTES,
  blockMs: FIFTEEN_MINUTES,
};

const REGISTER_LIMIT = {
  max: 5,
  windowMs: SIXTY_MINUTES,
  blockMs: SIXTY_MINUTES,
};

const REGISTER_BLOCKED_MESSAGE =
  "Terlalu banyak pendaftaran. Coba lagi nanti.";

// Dibuat sekali saat modul dimuat agar username yang tidak ada tetap melewati
// verifikasi dengan biaya waktu yang serupa.
const dummyPasswordHash = hashPassword("simrt-timing-equalizer");

export type LoginResult =
  | { ok: true; data: { mustChangePassword: boolean } }
  | { ok: false; error: string; code?: "INTERNAL" };

function pairKey(username: string, address: string): string {
  return `login:pair:${username}:${address}`;
}

function ipKey(address: string): string {
  return `login:ip:${address}`;
}

function accountKey(username: string): string {
  return `login:account:${username}`;
}

function registerIpKey(address: string): string {
  return `register:ip:${address}`;
}

async function getRequestIp(): Promise<string | null> {
  return getClientIp(await headers());
}

function logActionError(action: string, error: unknown): void {
  const name = error instanceof Error ? error.name : "UnknownError";
  const rawCode =
    typeof error === "object" && error !== null
      ? (error as { code?: unknown }).code
      : undefined;
  const suffix =
    typeof rawCode === "string" && rawCode.length > 0 ? ` (${rawCode})` : "";

  console.error(`${action} gagal:`, `${name}${suffix}`);
}

export async function loginAction(input: {
  username: string;
  password: string;
}): Promise<LoginResult> {
  try {
    const keyUsername =
      normalizeUsername(
        (input as { username?: unknown } | null)?.username,
      ) ?? "invalid";
    const detectedIp = await getRequestIp();
    const ip =
      detectedIp === null ? null : normalizeIpForRateLimit(detectedIp);
    const address = ip ?? "noip";
    const combinedKey = pairKey(keyUsername, address);
    const usernameKey = accountKey(keyUsername);

    // Konsumsi kuota sebelum verifikasi password agar percobaan paralel tidak
    // bisa lolos lebih dari batas. Klien tanpa IP tidak punya bucket IP global.
    const [combined, addressStatus, account] = await Promise.all([
      consumeAttempt(combinedKey, PAIR_LIMIT),
      ip === null
        ? Promise.resolve({ allowed: true, retryAfterMs: 0 })
        : consumeAttempt(ipKey(ip), IP_LIMIT),
      consumeAttempt(usernameKey, ACCOUNT_LIMIT),
    ]);

    if (!combined.allowed || !addressStatus.allowed || !account.allowed) {
      return { ok: false, error: TOO_MANY_ATTEMPTS_MESSAGE };
    }

    const parsed = loginSchema.safeParse(input);

    if (!parsed.success) {
      return { ok: false, error: LOGIN_FAILURE_MESSAGE };
    }

    const { username, password } = parsed.data;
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
      // audit_logs mewajibkan org_id, jadi hanya dicatat bila pengguna ditemukan.
      if (user) {
        await db.insert(auditLogs).values({
          orgId: user.orgId,
          userId: user.id,
          action: "auth.login.failed",
          module: "auth",
          entityType: "user",
          entityId: user.id,
          metadata: {},
        });
      }

      return { ok: false, error: LOGIN_FAILURE_MESSAGE };
    }

    // Hanya pasangan username+IP yang direset; pembatas IP dan username tetap.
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
      metadata: {},
    });

    return { ok: true, data: { mustChangePassword: user.mustChangePassword } };
  } catch (error) {
    logActionError("loginAction", error);
    return {
      ok: false,
      error: INTERNAL_ERROR_MESSAGE,
      code: "INTERNAL",
    };
  }
}

export type LogoutResult =
  | { ok: true }
  | { ok: false; error: string; code: "INTERNAL" };

export async function logoutAction(): Promise<LogoutResult> {
  try {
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
  } catch (error) {
    logActionError("logoutAction", error);
    return {
      ok: false,
      error: INTERNAL_ERROR_MESSAGE,
      code: "INTERNAL",
    };
  }
}

function toFieldErrors(error: ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};

  for (const issue of error.issues) {
    const key =
      issue.path.length > 0 ? issue.path.map(String).join(".") : "_form";
    const messages = fieldErrors[key] ?? (fieldErrors[key] = []);
    messages.push(issue.message);
  }

  return fieldErrors;
}

export type RegisterActionResult = ActionResult<{
  slug: string;
  sessionStarted: boolean;
}>;

/**
 * Pendaftaran RT bersifat publik. Rate limit dijalankan lebih dulu, lalu
 * validasi, pembuatan data secara atomik, dan sesi untuk admin baru.
 */
export async function registerOrganizationAction(
  input: unknown,
): Promise<RegisterActionResult> {
  try {
    const detectedIp = await getRequestIp();

    if (detectedIp === null && process.env.NODE_ENV === "production") {
      console.error(
        "Client IP tidak terdeteksi; periksa CLIENT_IP_HEADER dan TRUSTED_PROXY_COUNT",
      );
      return {
        ok: false,
        error: INTERNAL_ERROR_MESSAGE,
        code: "INTERNAL",
      };
    }

    const address =
      detectedIp === null
        ? "127.0.0.1"
        : normalizeIpForRateLimit(detectedIp);
    const key = registerIpKey(address);
    const status = await consumeAttempt(key, REGISTER_LIMIT);

    if (!status.allowed) {
      return {
        ok: false,
        error: REGISTER_BLOCKED_MESSAGE,
        code: "RATE_LIMITED",
      };
    }

    const parsed = registerOrganizationSchema.safeParse(input);

    if (!parsed.success) {
      return {
        ok: false,
        error: "Data pendaftaran tidak valid.",
        code: "VALIDATION",
        fieldErrors: toFieldErrors(parsed.error),
      };
    }

    const result = await registerOrganization(parsed.data);

    if (!result.ok) {
      return { ok: false, error: result.error, code: result.code };
    }

    try {
      await setSessionCookie(
        result.data.sessionToken,
        result.data.sessionExpiresAt,
      );
    } catch (error) {
      logActionError("registerOrganizationAction.setSessionCookie", error);
      return {
        ok: true,
        data: { slug: result.data.slug, sessionStarted: false },
      };
    }

    return {
      ok: true,
      data: { slug: result.data.slug, sessionStarted: true },
    };
  } catch (error) {
    logActionError("registerOrganizationAction", error);
    return {
      ok: false,
      error: INTERNAL_ERROR_MESSAGE,
      code: "INTERNAL",
    };
  }
}
