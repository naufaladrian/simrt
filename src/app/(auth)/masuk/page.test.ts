import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  isRegistrationOpen: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));
vi.mock("@/lib/session", () => ({
  getSession: mocks.getSession,
}));
vi.mock("@/modules/auth/queries", () => ({
  isRegistrationOpen: mocks.isRegistrationOpen,
}));
vi.mock("@/modules/auth/components/login-form", () => ({
  LoginForm: () => createElement("form", { "data-testid": "login-form" }),
}));

import LoginPage from "./page";

describe("/masuk", () => {
  beforeEach(() => {
    mocks.getSession.mockReset();
    mocks.isRegistrationOpen.mockReset();
    mocks.redirect.mockClear();
  });

  it("menampilkan tautan Daftarkan RT hanya saat belum ada organisasi", async () => {
    mocks.getSession.mockResolvedValue(null);
    mocks.isRegistrationOpen.mockResolvedValue(true);

    const html = renderToStaticMarkup(
      await LoginPage({ searchParams: Promise.resolve({}) }),
    );

    expect(html).toContain('href="/daftar"');
    expect(html).toContain("Daftarkan RT");
  });

  it("menyembunyikan tautan Daftarkan RT setelah organisasi terdaftar", async () => {
    mocks.getSession.mockResolvedValue(null);
    mocks.isRegistrationOpen.mockResolvedValue(false);

    const html = renderToStaticMarkup(
      await LoginPage({ searchParams: Promise.resolve({}) }),
    );

    expect(html).not.toContain('href="/daftar"');
    expect(html).not.toContain("Daftarkan RT");
  });
});
