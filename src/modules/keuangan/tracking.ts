export type TrackingResident = {
  id: string;
  name: string;
  address: string | null;
};

export type TrackingTransaction = {
  residentId: string | null;
  categoryId?: string | null;
  amount: number;
  transactionDate?: string;
  /** Bulan iuran yang dibayar (YYYY-MM-DD); jatuh ke tanggal transaksi bila kosong. */
  periodMonth?: string | null;
  cancelledAt?: Date | null;
};

export type TrackingCellStatus = "paid" | "unpaid" | "current" | "none";

export type TrackingCell = {
  month: string;
  status: TrackingCellStatus;
  totalPaid: number;
  shortLabel: string;
  fullLabel: string;
  obligated: boolean;
};

export type TrackingRow = {
  residentId: string;
  residentName: string;
  residentAddress: string | null;
  initials: string;
  cells: TrackingCell[];
  dueCount: number;
  arrears: number;
  isLunas: boolean;
};

export type CashTrackingMonth = {
  key: string;
  shortLabel: string;
  fullLabel: string;
  isCurrent: boolean;
};

export type CashTrackingStartSource = "category" | "transaction" | null;

export type CashTracking = {
  year: number;
  nominal: number;
  totalCollected: number;
  transactionCount: number;
  paidCurrentMonth: number;
  lunasCount: number;
  arrearsCount: number;
  /** Bulan efektif kewajiban iuran dimulai (JSON `YYYY-MM`), atau null. */
  startMonth: string | null;
  /** Asal bulan mulai: pengaturan kategori, setoran pertama, atau belum ada. */
  startSource: CashTrackingStartSource;
  months: CashTrackingMonth[];
  rows: TrackingRow[];
};

const monthNames = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const monthShortNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

function monthKey(year: number, monthIndex: number) {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
}

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

function transactionPeriodMonth(transaction: TrackingTransaction) {
  return (transaction.periodMonth ?? transaction.transactionDate ?? "").slice(0, 7);
}

/**
 * Menyusun tabel tracking iuran kas rutin per warga untuk satu tahun.
 *
 * Data masukan harus sudah ter-scope ke satu RT dan satu kelompok. Transaksi
 * batal diabaikan. Kewajiban bulanan dimulai dari `startMonth` (pengaturan
 * kategori) bila diisi; jika tidak, mengikuti bulan pertama ada setoran aktif
 * pada tahun terpilih. Bulan berjalan belum dihitung menunggak.
 */
export function buildCashTracking(input: {
  year: number;
  today: string;
  residents: TrackingResident[];
  transactions: TrackingTransaction[];
  categoryId?: string;
  startMonth?: string | null;
}): CashTracking {
  const { year, today, residents } = input;
  const currentYM = today.slice(0, 7);
  const currentYear = Number(today.slice(0, 4));

  const byResident = new Map<string, Map<string, number>>();
  const amountCounts = new Map<number, number>();
  let earliestTransactionYM: string | null = null;
  let totalCollected = 0;
  let transactionCount = 0;

  for (const transaction of input.transactions) {
    const { residentId, amount } = transaction;
    const month = transactionPeriodMonth(transaction);
    if (!residentId || transaction.cancelledAt || !month.startsWith(`${year}-`) ||
        (input.categoryId && transaction.categoryId !== input.categoryId)) continue;

    const payments = byResident.get(residentId) ?? new Map<string, number>();
    payments.set(month, (payments.get(month) ?? 0) + amount);
    byResident.set(residentId, payments);
    amountCounts.set(amount, (amountCounts.get(amount) ?? 0) + 1);
    if (!earliestTransactionYM || month < earliestTransactionYM) earliestTransactionYM = month;
    totalCollected += amount;
    transactionCount++;
  }

  let nominal = 0;
  let nominalCount = 0;
  for (const [amount, count] of amountCounts) {
    if (count > nominalCount || (count === nominalCount && amount > nominal)) {
      nominal = amount;
      nominalCount = count;
    }
  }

  const configuredStartYM = input.startMonth ?? null;
  const earliestYM = configuredStartYM ?? earliestTransactionYM;
  const startSource: CashTrackingStartSource = configuredStartYM
    ? "category"
    : earliestTransactionYM
      ? "transaction"
      : null;

  const months: CashTrackingMonth[] = monthNames.map((fullLabel, index) => {
    const key = monthKey(year, index);
    const isCurrent = key === currentYM;
    return {
      key,
      shortLabel: monthShortNames[index] ?? String(index + 1),
      fullLabel,
      isCurrent,
    };
  });

  let paidCurrentMonth = 0;

  const rows: TrackingRow[] = residents.map((resident) => {
    const payments = byResident.get(resident.id);
    const cells = months.map((month) =>
      trackingCell(month, payments?.get(month.key) ?? 0, earliestYM, currentYM),
    );

    const dueCount = cells.filter((cell) => cell.obligated).length;
    const arrears = cells.filter((cell) => cell.status === "unpaid").length;
    const isLunas = dueCount > 0 && arrears === 0;

    if (
      year === currentYear &&
      cells.some((cell) => cell.month === currentYM && cell.status === "paid")
    ) {
      paidCurrentMonth += 1;
    }

    return {
      residentId: resident.id,
      residentName: resident.name,
      residentAddress: resident.address,
      initials: initialsOf(resident.name),
      cells,
      dueCount,
      arrears,
      isLunas,
    };
  });

  return {
    year,
    nominal,
    totalCollected,
    transactionCount,
    paidCurrentMonth,
    lunasCount: rows.filter((row) => row.isLunas).length,
    arrearsCount: rows.filter((row) => row.arrears > 0).length,
    startMonth: earliestYM,
    startSource,
    months,
    rows,
  };
}

// Label dan status dapat diturunkan dari bulan yang sama untuk semua warga.
export function trackingCell(
  month: CashTrackingMonth, totalPaid: number, start: string | null, current: string,
): TrackingCell {
  const obligated = !!start && month.key >= start && month.key <= current;
  return {
    month: month.key,
    totalPaid,
    obligated,
    shortLabel: month.shortLabel,
    fullLabel: month.fullLabel,
    status: totalPaid > 0 ? "paid" : !obligated ? "none" : month.isCurrent ? "current" : "unpaid",
  };
}

export function compactTracking(tracking: CashTracking) {
  return {
    ...tracking,
    rows: tracking.rows.map(({ cells, ...row }) => ({
      ...row,
      payments: cells.map((cell) => cell.totalPaid),
    })),
  };
}

export type CompactTracking = ReturnType<typeof compactTracking>;

export type TrackingPage = CompactTracking & {
  residentCount: number;
  page: number;
  pages: number;
  resetFilters: boolean;
};
