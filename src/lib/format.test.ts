import { describe, expect, it } from "vitest";

import { formatDateShort, formatMonthYear, formatRupiah } from "./format";

describe("formatRupiah", () => {
  it("memformat bilangan bulat rupiah dengan pemisah ribuan Indonesia", () => {
    expect(formatRupiah(0)).toBe("Rp 0");
    expect(formatRupiah(15000)).toBe("Rp 15.000");
    expect(formatRupiah(1_250_000)).toBe("Rp 1.250.000");
  });

  it("menangani nilai negatif dan memotong pecahan", () => {
    expect(formatRupiah(-2500)).toBe("-Rp 2.500");
    expect(formatRupiah(1234.9)).toBe("Rp 1.234");
    expect(formatRupiah(Number.NaN)).toBe("Rp 0");
  });
});

describe("formatDateShort", () => {
  it("memformat tanggal date menjadi ringkas", () => {
    expect(formatDateShort("2026-01-05")).toBe("5 Jan 2026");
    expect(formatDateShort("2026-12-31")).toBe("31 Des 2026");
    expect(formatDateShort("bukan-tanggal")).toBe("bukan-tanggal");
  });
});

describe("formatMonthYear", () => {
  it("memformat bulan YYYY-MM menjadi nama bulan Indonesia", () => {
    expect(formatMonthYear("2025-01")).toBe("Januari 2025");
    expect(formatMonthYear("2026-12")).toBe("Desember 2026");
    expect(formatMonthYear("tidak-valid")).toBe("tidak-valid");
  });
});
