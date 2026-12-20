import { describe, expect, it } from "vitest";

import { parseCsv, readXlsx } from "@/test/spreadsheet";
import {
  buildCashExportRows,
  buildCashReportCsv,
  buildCashReportXlsx,
  cashExportHeaders,
  cashExportFilename,
  type CashExportTransaction,
} from "./export";

const sampleTransactions: CashExportTransaction[] = [
  {
    transactionDate: "2026-03-01",
    type: "kas_rutin",
    categoryName: "Iuran Bulanan",
    description: 'Iuran "Maret", khusus\nbaris kedua',
    residentName: "Budi Santoso",
    periodMonth: "2026-03-01",
    amount: 50000,
  },
  {
    transactionDate: "2026-03-15",
    type: "income",
    categoryName: "Donasi",
    description: "Sumbangan, warga & alumni",
    residentName: "Tidak dipakai",
    periodMonth: null,
    amount: 25000,
  },
  {
    transactionDate: "2026-03-31",
    type: "expense",
    categoryName: "Kebersihan",
    description: "Beli sapu <baru>",
    residentName: null,
    periodMonth: null,
    amount: 12000,
  },
];

describe("ekspor rincian transaksi keuangan", () => {
  it("menggunakan kolom dan baris yang sama untuk CSV dan XLSX", () => {
    const rows = buildCashExportRows(sampleTransactions);
    const csv = buildCashReportCsv(rows);
    const xlsx = buildCashReportXlsx(rows);

    expect(csv.startsWith("\uFEFF")).toBe(true);
    const csvRows = parseCsv(csv);
    expect(csvRows).toHaveLength(4);
    expect(csvRows[0]).toEqual([...cashExportHeaders]);
    expect(csvRows[1]).toEqual([
      "2026-03-01",
      "Kas Rutin",
      "Iuran Bulanan",
      'Iuran "Maret", khusus\nbaris kedua',
      "Budi Santoso",
      "Maret 2026",
      "50000",
    ]);
    expect(csvRows[2]).toEqual([
      "2026-03-15",
      "Pemasukan Lain",
      "Donasi",
      "Sumbangan, warga & alumni",
      "",
      "",
      "25000",
    ]);
    expect(csvRows[3]).toEqual([
      "2026-03-31",
      "Pengeluaran",
      "Kebersihan",
      "Beli sapu <baru>",
      "",
      "",
      "12000",
    ]);

    const workbook = readXlsx(xlsx);
    expect(workbook.sheetName).toBe("Transaksi");
    expect(workbook.rows).toHaveLength(4);
    expect(workbook.rows.map((row) => row.map((cell) => cell.value))).toEqual(
      csvRows,
    );

    const amountCells = workbook.rows.slice(1).map((row) => row[6]);
    expect(amountCells.every((cell) => cell.kind === "number")).toBe(true);
    expect(
      amountCells.reduce((total, cell) => total + Number(cell.value), 0),
    ).toBe(87000);
  });

  it("menjaga teks pengguna sebagai teks dan mencegah formula di CSV", () => {
    const rows = buildCashExportRows([
      {
        transactionDate: "2026-04-01",
        type: "income",
        categoryName: "Lain-lain",
        description: "=1+1",
        residentName: null,
        periodMonth: null,
        amount: 1000,
      },
    ]);
    const csv = buildCashReportCsv(rows);
    const csvRows = parseCsv(csv);
    expect(csvRows[1][3]).toBe("'=1+1");

    const workbook = readXlsx(buildCashReportXlsx(rows));
    expect(workbook.rows[1][3]).toEqual({ value: "=1+1", kind: "text" });
    expect(workbook.rows[1][6]).toEqual({ value: "1000", kind: "number" });
  });

  it("membuat nama file sesuai periode dan format", () => {
    expect(cashExportFilename("2026-03-01", "2026-03-31", "csv")).toBe(
      "laporan-kas-2026-03-01-2026-03-31.csv",
    );
    expect(cashExportFilename("2026-03-01", "2026-03-31", "xlsx")).toBe(
      "laporan-kas-2026-03-01-2026-03-31.xlsx",
    );
  });
});
