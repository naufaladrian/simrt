import { describe, expect, it } from "vitest";

import { buildCashTracking, compactTracking, trackingCell } from "./tracking";

const residents = [
  { id: "r1", name: "Budi Santoso", address: "Jl. Melati 1" },
  { id: "r2", name: "Siti" , address: null },
  { id: "r3", name: "Andi Wijaya", address: "Jl. Mawar 2" },
];

describe("buildCashTracking", () => {
  it("mengembalikan bulan dan baris kosong tanpa data", () => {
    const tracking = buildCashTracking({
      year: 2026,
      today: "2026-12-16",
      residents: [],
      transactions: [],
    });
    expect(tracking.months).toHaveLength(12);
    expect(tracking.rows).toEqual([]);
    expect(tracking.nominal).toBe(0);
    expect(tracking.totalCollected).toBe(0);
    expect(tracking.transactionCount).toBe(0);
    expect(tracking.paidCurrentMonth).toBe(0);
    expect(tracking.lunasCount).toBe(0);
    expect(tracking.arrearsCount).toBe(0);
    expect(tracking.startMonth).toBeNull();
    expect(tracking.startSource).toBeNull();
  });

  it("memilih nominal paling sering dan nominal tertinggi saat seri", () => {
    const tracking = buildCashTracking({
      year: 2026,
      today: "2026-12-16",
      residents: [residents[0]],
      transactions: [
        {
          residentId: "r1",
          amount: 50000,
          transactionDate: "2026-01-10",
          cancelledAt: null,
        },
        {
          residentId: "r1",
          amount: 50000,
          transactionDate: "2026-02-10",
          cancelledAt: null,
        },
        {
          residentId: "r1",
          amount: 75000,
          transactionDate: "2026-03-10",
          cancelledAt: null,
        },
        {
          residentId: "r1",
          amount: 75000,
          transactionDate: "2026-04-10",
          cancelledAt: null,
        },
        {
          residentId: "r1",
          amount: 75000,
          transactionDate: "2026-05-10",
          cancelledAt: new Date(),
        },
      ],
    });
    expect(tracking.nominal).toBe(75000);
  });

  it("menghitung kewajiban sejak bulan pertama setoran dan tidak menghitung bulan berjalan sebagai tunggakan", () => {
    const tracking = buildCashTracking({
      year: 2026,
      today: "2026-04-16",
      residents,
      transactions: [
        {
          residentId: "r1",
          amount: 20000,
          transactionDate: "2026-02-05",
          cancelledAt: null,
        },
        {
          residentId: "r1",
          amount: 30000,
          transactionDate: "2026-02-20",
          cancelledAt: null,
        },
        {
          residentId: "r2",
          amount: 20000,
          transactionDate: "2026-02-05",
          cancelledAt: null,
        },
        {
          residentId: "r2",
          amount: 20000,
          transactionDate: "2026-04-02",
          cancelledAt: null,
        },
        {
          residentId: "r3",
          amount: 20000,
          transactionDate: "2026-02-05",
          cancelledAt: null,
        },
        {
          residentId: "r3",
          amount: 20000,
          transactionDate: "2026-03-01",
          cancelledAt: null,
        },
        {
          residentId: "r3",
          amount: 20000,
          transactionDate: "2026-04-01",
          cancelledAt: null,
        },
        {
          residentId: null,
          amount: 20000,
          transactionDate: "2026-03-01",
          cancelledAt: null,
        },
        {
          residentId: "r1",
          amount: 20000,
          transactionDate: "2025-12-10",
          cancelledAt: null,
        },
        {
          residentId: "r1",
          amount: 20000,
          transactionDate: "2026-03-10",
          cancelledAt: new Date(),
        },
      ],
    });

    expect(tracking.totalCollected).toBe(150000);
    expect(tracking.transactionCount).toBe(7);
    expect(tracking.nominal).toBe(20000);
    expect(tracking.paidCurrentMonth).toBe(2);
    expect(tracking.lunasCount).toBe(1);
    expect(tracking.arrearsCount).toBe(2);
    expect(tracking.startMonth).toBe("2026-02");
    expect(tracking.startSource).toBe("transaction");

    const r1 = tracking.rows.find((row) => row.residentId === "r1")!;
    expect(r1.residentAddress).toBe("Jl. Melati 1");
    expect(r1.initials).toBe("BS");
    expect(r1.cells[0].status).toBe("none");
    expect(r1.cells[0].obligated).toBe(false);
    expect(r1.cells[1].status).toBe("paid");
    expect(r1.cells[1].totalPaid).toBe(50000);
    expect(r1.cells[2].status).toBe("unpaid");
    expect(r1.cells[3].status).toBe("current");
    expect(r1.cells[11].status).toBe("none");
    expect(r1.dueCount).toBe(3);
    expect(r1.arrears).toBe(1);
    expect(r1.isLunas).toBe(false);

    const r2 = tracking.rows.find((row) => row.residentId === "r2")!;
    expect(r2.residentAddress).toBeNull();
    expect(r2.initials).toBe("SI");
    expect(r2.cells[1].status).toBe("paid");
    expect(r2.cells[2].status).toBe("unpaid");
    expect(r2.cells[3].status).toBe("paid");
    expect(r2.arrears).toBe(1);
    expect(r2.isLunas).toBe(false);

    const r3 = tracking.rows.find((row) => row.residentId === "r3")!;
    expect(r3.cells[0].status).toBe("none");
    expect(r3.cells[1].status).toBe("paid");
    expect(r3.cells[2].status).toBe("paid");
    expect(r3.cells[3].status).toBe("paid");
    expect(r3.dueCount).toBe(3);
    expect(r3.arrears).toBe(0);
    expect(r3.isLunas).toBe(true);
  });

  it("memfilter transaksi tracking berdasarkan kategori kas rutin", () => {
    const tracking = buildCashTracking({
      year: 2026,
      today: "2026-04-16",
      categoryId: "cat-a",
      residents: [residents[0]],
      transactions: [
        {
          residentId: "r1",
          categoryId: "cat-a",
          amount: 50000,
          transactionDate: "2026-02-05",
          cancelledAt: null,
        },
        {
          residentId: "r1",
          categoryId: "cat-b",
          amount: 75000,
          transactionDate: "2026-03-05",
          cancelledAt: null,
        },
      ],
    });
    expect(tracking.nominal).toBe(50000);
    expect(tracking.totalCollected).toBe(50000);
    expect(tracking.transactionCount).toBe(1);
    expect(tracking.rows[0].cells[1]).toMatchObject({
      status: "paid",
      totalPaid: 50000,
    });
    expect(tracking.rows[0].cells[2].status).toBe("unpaid");
    expect(tracking.rows[0].arrears).toBe(1);
  });

  it("memakai bulan mulai iuran dari pengaturan kategori sebagai awal kewajiban", () => {
    const tracking = buildCashTracking({
      year: 2026,
      today: "2026-04-16",
      residents: [residents[0]],
      startMonth: "2026-01",
      transactions: [
        {
          residentId: "r1",
          amount: 50000,
          transactionDate: "2026-03-10",
          cancelledAt: null,
        },
      ],
    });
    expect(tracking.startMonth).toBe("2026-01");
    expect(tracking.startSource).toBe("category");

    const row = tracking.rows[0];
    expect(row.cells[0]).toMatchObject({
      status: "unpaid",
      obligated: true,
    });
    expect(row.cells[1]).toMatchObject({
      status: "unpaid",
      obligated: true,
    });
    expect(row.cells[2]).toMatchObject({
      status: "paid",
      obligated: true,
      totalPaid: 50000,
    });
    expect(row.cells[3]).toMatchObject({
      status: "current",
      obligated: true,
    });
    expect(row.cells[4].obligated).toBe(false);
    expect(row.dueCount).toBe(4);
    expect(row.arrears).toBe(2);
  });

  it("tidak menghitung kewajiban sebelum bulan mulai kategori meski ada setoran lebih awal", () => {
    const tracking = buildCashTracking({
      year: 2026,
      today: "2026-04-16",
      residents: [residents[0]],
      startMonth: "2026-03",
      transactions: [
        {
          residentId: "r1",
          amount: 50000,
          transactionDate: "2026-01-10",
          cancelledAt: null,
        },
      ],
    });
    expect(tracking.startMonth).toBe("2026-03");
    expect(tracking.startSource).toBe("category");

    const row = tracking.rows[0];
    expect(row.cells[0]).toMatchObject({
      status: "paid",
      obligated: false,
    });
    expect(row.cells[1]).toMatchObject({
      status: "none",
      obligated: false,
    });
    expect(row.cells[2]).toMatchObject({
      status: "unpaid",
      obligated: true,
    });
    expect(row.cells[3]).toMatchObject({
      status: "current",
      obligated: true,
    });
    expect(row.dueCount).toBe(2);
    expect(row.arrears).toBe(1);
  });

  it("menghitung setoran ke bulan iuran meski tanggal bayar berbeda", () => {
    const tracking = buildCashTracking({
      year: 2026,
      today: "2026-12-16",
      residents: [residents[0]],
      transactions: [
        {
          residentId: "r1",
          amount: 50000,
          transactionDate: "2026-12-16",
          periodMonth: "2026-10-01",
          cancelledAt: null,
        },
        {
          residentId: "r1",
          amount: 50000,
          transactionDate: "2026-12-16",
          periodMonth: "2026-11-01",
          cancelledAt: null,
        },
      ],
    });
    expect(tracking.startMonth).toBe("2026-10");
    expect(tracking.startSource).toBe("transaction");

    const row = tracking.rows[0];
    expect(row.cells[9]).toMatchObject({
      status: "paid",
      totalPaid: 50000,
    });
    expect(row.cells[10]).toMatchObject({
      status: "paid",
      totalPaid: 50000,
    });
    expect(row.cells[11]).toMatchObject({
      status: "current",
      totalPaid: 0,
    });
    expect(row.cells[8].status).toBe("none");
    expect(row.dueCount).toBe(3);
    expect(row.arrears).toBe(0);
    expect(row.isLunas).toBe(true);
  });

  it("tidak menghitung tunggakan untuk tahun yang belum berjalan", () => {
    const tracking = buildCashTracking({
      year: 2027,
      today: "2026-12-16",
      residents: [residents[0]],
      transactions: [],
    });
    expect(tracking.rows[0].dueCount).toBe(0);
    expect(tracking.rows[0].arrears).toBe(0);
    expect(tracking.rows[0].isLunas).toBe(false);
    expect(tracking.paidCurrentMonth).toBe(0);
  });
});

it("menjaga centang dan jumlah setoran per warga saat rekap diringkas", () => {
  const payment = { residentId: "r2", periodMonth: "2026-02-01", amount: 10000 };
  const tracking = buildCashTracking({
    residents,
    year: 2026,
    today: "2026-03-10",
    transactions: [
      payment,
      { ...payment, amount: 5000 },
      { ...payment, cancelledAt: new Date() },
      { ...payment, residentId: "r1", periodMonth: "2026-01-01" },
    ],
  });
  const compact = compactTracking(tracking);
  expect(compact.totalCollected).toBe(25000);
  expect(compact.transactionCount).toBe(3);
  expect(compact.rows[1].payments[1]).toBe(15000);
  expect(compact.rows[0].payments[1]).toBe(0);
  compact.rows.forEach((row, index) => {
    expect(compact.months.map((month, i) =>
      trackingCell(month, row.payments[i], compact.startMonth, "2026-03"),
    )).toEqual(tracking.rows[index].cells);
  });
});
