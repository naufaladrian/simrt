import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  cookies: vi.fn(),
  getSession: vi.fn(),
  createSession: vi.fn(),
  destroySession: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: mocks.headers,
  cookies: mocks.cookies,
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));
vi.mock("@/lib/session", () => ({
  getSession: mocks.getSession,
  createSession: mocks.createSession,
  destroySession: mocks.destroySession,
}));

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
  mocks.getSession.mockResolvedValue(null);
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

    mocks.getSession.mockRejectedValue(new Error(secret));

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
});
