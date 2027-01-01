import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  cookies: vi.fn(),
  revalidatePath: vi.fn(),
  getFreshSession: vi.fn(),
  getSessionToken: vi.fn(),
  createSession: vi.fn(),
  destroySession: vi.fn(),
  insertSession: vi.fn(),
  deleteSessionByToken: vi.fn(),
  clearSessionCookie: vi.fn(),
  setSessionCookie: vi.fn(),
  registerOrganization: vi.fn(),
  consumeAttempt: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: mocks.headers,
  cookies: mocks.cookies,
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));
vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));
vi.mock("@/lib/session", () => ({
  getFreshSession: mocks.getFreshSession,
  getSessionToken: mocks.getSessionToken,
  createSession: mocks.createSession,
  destroySession: mocks.destroySession,
  insertSession: mocks.insertSession,
  deleteSessionByToken: mocks.deleteSessionByToken,
  clearSessionCookie: mocks.clearSessionCookie,
  setSessionCookie: mocks.setSessionCookie,
}));
vi.mock("./register", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./register")>();
  return { ...actual, registerOrganization: mocks.registerOrganization };
});
vi.mock("./rate-limit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./rate-limit")>();
  return { ...actual, consumeAttempt: mocks.consumeAttempt };
});

import {
  loginAction,
  logoutAction,
  registerOrganizationAction,
} from "./actions";

const INTERNAL_RESULT = {
  ok: false,
  error: "Terjadi kesalahan. Coba lagi.",
  code: "INTERNAL",
} as const;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.headers.mockResolvedValue(new Headers());
  mocks.getFreshSession.mockResolvedValue(null);
  mocks.consumeAttempt.mockResolvedValue({ allowed: true, retryAfterMs: 0 });
});

describe("guarded server actions", () => {
  it("loginAction tidak membocorkan error tak terduga", async () => {
    const secret = "rahasia-koneksi-database";
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    mocks.headers.mockRejectedValue(new Error(secret));

    try {
      const result = await loginAction({
        username: "pengguna-uji",
        password: "KataSandi123",
      });
      const logged = errorSpy.mock.calls.flat().join(" ");

      expect(result).toEqual(INTERNAL_RESULT);
      expect(logged).not.toContain(secret);
      expect(mocks.createSession).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("logoutAction tidak membocorkan error tak terduga", async () => {
    const secret = "rahasia-sesi-pengguna";
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    mocks.getFreshSession.mockRejectedValue(new Error(secret));

    try {
      const result = await logoutAction();
      const logged = errorSpy.mock.calls.flat().join(" ");

      expect(result).toEqual(INTERNAL_RESULT);
      expect(logged).not.toContain(secret);
      expect(mocks.destroySession).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("registerOrganizationAction tidak membocorkan error tak terduga", async () => {
    const secret = "rahasia-pendaftaran";
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    mocks.headers.mockRejectedValue(new Error(secret));

    try {
      const result = await registerOrganizationAction({});
      const logged = errorSpy.mock.calls.flat().join(" ");

      expect(result).toEqual(INTERNAL_RESULT);
      expect(logged).not.toContain(secret);
      expect(mocks.createSession).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("registerOrganizationAction menolak pendaftaran tanpa IP di production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await registerOrganizationAction({
        orgName: "RT 01",
        rt: "001",
        rw: "002",
        admin: {
          name: "Admin",
          username: "admin.rt01",
          password: "KataSandi123",
        },
      });

      expect(result).toEqual(INTERNAL_RESULT);
      expect(mocks.registerOrganization).not.toHaveBeenCalled();
      expect(mocks.consumeAttempt).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledWith(
        "Client IP tidak terdeteksi; periksa CLIENT_IP_HEADER dan TRUSTED_PROXY_COUNT",
      );
    } finally {
      errorSpy.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it("registerOrganizationAction memakai 127.0.0.1 di development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    mocks.registerOrganization.mockResolvedValue({
      ok: true,
      data: {
        orgId: "org-1",
        slug: "rt-01",
        adminUserId: "user-1",
        sessionToken: "token-rahasia",
        sessionExpiresAt: new Date("2026-01-01T00:00:00Z"),
      },
    });

    try {
      const result = await registerOrganizationAction({
        orgName: "RT 01",
        rt: "001",
        rw: "002",
        admin: {
          name: "Admin",
          username: "admin.rt01",
          password: "KataSandi123",
        },
      });

      expect(result).toEqual({
        ok: true,
        data: { slug: "rt-01", sessionStarted: true },
      });
      expect(mocks.consumeAttempt).toHaveBeenCalledWith(
        "register:ip:127.0.0.1",
        expect.any(Object),
      );
      expect(mocks.registerOrganization).toHaveBeenCalledOnce();
      expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("registerOrganizationAction meneruskan penolakan REGISTRATION_CLOSED tanpa membuat sesi", async () => {
    vi.stubEnv("NODE_ENV", "development");
    mocks.registerOrganization.mockResolvedValue({
      ok: false,
      error: "RT sudah terdaftar. Silakan masuk dengan akun pengurus.",
      code: "REGISTRATION_CLOSED",
    });

    try {
      const result = await registerOrganizationAction({
        orgName: "RT 02",
        rt: "002",
        rw: "003",
        admin: {
          name: "Admin",
          username: "admin.rt02",
          password: "KataSandi123",
        },
      });

      expect(result).toEqual({
        ok: false,
        error: "RT sudah terdaftar. Silakan masuk dengan akun pengurus.",
        code: "REGISTRATION_CLOSED",
      });
      expect(mocks.setSessionCookie).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("registerOrganizationAction mengembalikan ok:true saat cookie gagal setelah commit", async () => {
    mocks.registerOrganization.mockResolvedValue({
      ok: true,
      data: {
        orgId: "org-1",
        slug: "rt-01",
        adminUserId: "user-1",
        sessionToken: "token-rahasia",
        sessionExpiresAt: new Date("2026-01-01T00:00:00Z"),
      },
    });
    mocks.setSessionCookie.mockRejectedValue(new Error("cookie gagal"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await registerOrganizationAction({
        orgName: "RT 01",
        rt: "001",
        rw: "002",
        admin: { name: "Admin", username: "admin.rt01", password: "KataSandi123" },
      });

      expect(result).toEqual({
        ok: true,
        data: { slug: "rt-01", sessionStarted: false },
      });
      expect(mocks.setSessionCookie).toHaveBeenCalledOnce();
      expect(mocks.deleteSessionByToken).toHaveBeenCalledWith("token-rahasia");
      expect(mocks.createSession).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("logActionError mencatat kode SQLSTATE", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = Object.assign(new Error("gagal"), { code: "23505" });

    mocks.headers.mockRejectedValue(error);

    try {
      await loginAction({
        username: "pengguna-uji",
        password: "KataSandi123",
      });

      const logged = errorSpy.mock.calls.flat().join(" ");
      expect(logged).toContain("23505");
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("logActionError mengabaikan kode berformat bebas", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const freeFormCode = "bebas-sekali-123";
    const error = Object.assign(new Error("gagal"), { code: freeFormCode });

    mocks.headers.mockRejectedValue(error);

    try {
      await loginAction({
        username: "pengguna-uji",
        password: "KataSandi123",
      });

      const logged = errorSpy.mock.calls.flat().join(" ");
      expect(logged).not.toContain(freeFormCode);
    } finally {
      errorSpy.mockRestore();
    }
  });
});
