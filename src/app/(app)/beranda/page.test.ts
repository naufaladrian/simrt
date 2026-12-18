import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BerandaData } from "./data";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  getSessionPermissions: vi.fn(),
  getSessionGroupIdentity: vi.fn(),
  getSessionOrganizationIdentity: vi.fn(),
  loadBerandaData: vi.fn(),
}));

vi.mock("@/lib/session", () => ({
  requireSession: mocks.requireSession,
}));
vi.mock("@/lib/permissions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/permissions")>();
  return { ...actual, getSessionPermissions: mocks.getSessionPermissions };
});
vi.mock("@/modules/auth/queries", () => ({
  getSessionGroupIdentity: mocks.getSessionGroupIdentity,
  getSessionOrganizationIdentity: mocks.getSessionOrganizationIdentity,
}));
vi.mock("./data", () => ({
  loadBerandaData: mocks.loadBerandaData,
}));

import BerandaPage from "./page";

const session = { user: { orgId: "org-1", groupId: "group-1" } };

function fullData(): BerandaData {
  return {
    warga: { allowed: true, activeCount: { ok: true, data: 2 } },
    keuangan: {
      allowed: true,
      summary: {
        ok: true,
        data: {
          totalKasRutin: 150000,
          totalIncome: 90000,
          totalExpense: 30000,
          totalIn: 240000,
          totalOut: 30000,
          balance: 210000,
          transactionCount: 6,
        },
      },
      recentTransactions: {
        ok: true,
        data: [
          {
            id: "tx-1",
            type: "expense",
            transactionDate: "2026-02-15",
            description: "Beli alat kebersihan",
            amount: 30000,
          },
          {
            id: "tx-2",
            type: "income",
            transactionDate: "2026-02-01",
            description: "Donasi warga",
            amount: 100000,
          },
        ],
      },
      dues: {
        ok: true,
        data: {
          year: 2026,
          residentCount: 2,
          arrearsCount: 1,
          arrearsAmount: 50000,
          startMonth: "2026-01",
        },
      },
    },
    kegiatan: {
      allowed: true,
      upcoming: {
        ok: true,
        data: [
          {
            id: "activity-1",
            title: "Kerja bakti",
            location: "Balai warga",
            startsAt: new Date("2026-12-20T02:00:00Z"),
            endsAt: new Date("2026-12-20T04:00:00Z"),
          },
        ],
      },
    },
  };
}

describe("/beranda", () => {
  beforeEach(() => {
    mocks.requireSession.mockReset();
    mocks.getSessionPermissions.mockReset();
    mocks.getSessionGroupIdentity.mockReset();
    mocks.getSessionOrganizationIdentity.mockReset();
    mocks.loadBerandaData.mockReset();

    mocks.requireSession.mockResolvedValue(session);
    mocks.getSessionGroupIdentity.mockResolvedValue({
      name: "Bapak-bapak",
      type: "bapak",
    });
    mocks.getSessionOrganizationIdentity.mockResolvedValue({
      name: "RT Melati",
      rt: "001",
      rw: "002",
      kelurahanDesa: null,
      kecamatan: null,
      kotaKabupaten: null,
    });
  });

  it("menampilkan ringkasan kelompok dan hanya tautan modul yang diizinkan", async () => {
    mocks.getSessionPermissions.mockResolvedValue({
      isDefaultAdmin: false,
      modules: {
        warga: new Set(["lihat"]),
        keuangan: new Set(["lihat"]),
        kegiatan: new Set(["lihat"]),
      },
    });
    mocks.loadBerandaData.mockResolvedValue(fullData());

    const html = renderToStaticMarkup(await BerandaPage());

    expect(html).toContain(
      "Ringkasan Bapak-bapak di RT Melati (RT 001/RW 002).",
    );
    expect(html).toContain("2 warga aktif di kelompok");
    expect(html).toContain("Rp 210.000");
    expect(html).toContain("6 transaksi aktif");
    expect(html).toContain("Rp 50.000");
    expect(html).toContain("1 warga menunggak");
    expect(html).toContain("Kerja bakti");
    expect(html).toContain("Beli alat kebersihan");
    expect(html).toContain("15 Feb 2026");
    expect(html).toContain("Donasi warga");
    expect(html).toContain("− Rp 30.000");
    expect(html).toContain("+ Rp 100.000");

    expect(html).toContain('href="/warga"');
    expect(html).toContain('href="/keuangan"');
    expect(html).toContain('href="/kegiatan"');
    expect(html).not.toContain('href="/pengaturan"');
  });

  it("tidak mengirim data atau tautan modul yang tidak diizinkan", async () => {
    mocks.getSessionPermissions.mockResolvedValue({
      isDefaultAdmin: false,
      modules: { warga: new Set(["lihat"]) },
    });
    mocks.loadBerandaData.mockResolvedValue({
      warga: { allowed: true, activeCount: { ok: true, data: 2 } },
      keuangan: { allowed: false },
      kegiatan: { allowed: false },
    });

    const html = renderToStaticMarkup(await BerandaPage());

    expect(html).toContain('href="/warga"');
    expect(html).not.toContain('href="/keuangan"');
    expect(html).not.toContain('href="/kegiatan"');
    expect(html).not.toContain("Saldo kas");
    expect(html).not.toContain("Transaksi terbaru");
    expect(html).not.toContain("Agenda mendatang");
  });

  it("menampilkan empty state bila tidak ada kartu ringkasan yang diizinkan", async () => {
    mocks.getSessionPermissions.mockResolvedValue({
      isDefaultAdmin: false,
      modules: {},
    });
    mocks.loadBerandaData.mockResolvedValue({
      warga: { allowed: false },
      keuangan: { allowed: false },
      kegiatan: { allowed: false },
    });

    const html = renderToStaticMarkup(await BerandaPage());

    expect(html).toContain("Belum ada ringkasan yang dapat ditampilkan");
    expect(html).not.toContain("Akses cepat");
    expect(html).not.toContain("Transaksi terbaru");
  });

  it("membedakan data kosong dan gagal dimuat pada transaksi terbaru", async () => {
    mocks.getSessionPermissions.mockResolvedValue({
      isDefaultAdmin: false,
      modules: { keuangan: new Set(["lihat"]) },
    });
    const empty = fullData();
    if (!empty.keuangan.allowed) throw new Error("Keuangan harus diizinkan.");
    empty.keuangan.summary = {
      ok: true,
      data: {
        totalKasRutin: 0,
        totalIncome: 0,
        totalExpense: 0,
        totalIn: 0,
        totalOut: 0,
        balance: 0,
        transactionCount: 0,
      },
    };
    empty.keuangan.recentTransactions = { ok: true, data: [] };
    empty.keuangan.dues = {
      ok: true,
      data: {
        year: 2026,
        residentCount: 0,
        arrearsCount: 0,
        arrearsAmount: 0,
        startMonth: null,
      },
    };
    mocks.loadBerandaData.mockResolvedValueOnce(empty);

    const emptyHtml = renderToStaticMarkup(await BerandaPage());
    expect(emptyHtml).toContain("Rp 0");
    expect(emptyHtml).toContain("Belum ada transaksi aktif");
    expect(emptyHtml).toContain("Belum ada transaksi aktif tercatat.");
    expect(emptyHtml).toContain("Belum ada periode iuran");
    expect(emptyHtml).not.toContain('role="alert"');

    const failed = fullData();
    if (!failed.keuangan.allowed) throw new Error("Keuangan harus diizinkan.");
    failed.keuangan.recentTransactions = {
      ok: false,
      error: "Gagal memuat transaksi.",
      code: "INTERNAL",
    };
    mocks.loadBerandaData.mockResolvedValueOnce(failed);

    const failedHtml = renderToStaticMarkup(await BerandaPage());
    expect(failedHtml).toContain("Gagal memuat transaksi.");
    expect(failedHtml).toContain('role="alert"');
  });
});
