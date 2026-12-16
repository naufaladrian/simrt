export type TrackingResident = {
  id: string;
  name: string;
  address: string | null;
};

export type TrackingTransaction = {
  residentId: string | null;
  categoryId?: string | null;
  amount: number;
  transactionDate: string;
  /** Bulan iuran yang dibayar (YYYY-MM-DD); jatuh ke tanggal transaksi bila kosong. */
  periodMonth?: string | null;
  cancelledAt: Date | null;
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
  return (transaction.periodMonth ?? transaction.transactionDate).slice(0, 7);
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

  const activeTransactions = input.transactions.filter(
    (transaction) =>
      transaction.cancelledAt == null &&
      transaction.residentId != null &&
      transactionPeriodMonth(transaction).startsWith(`${year}-`) &&
      (!input.categoryId || transaction.categoryId === input.categoryId),
  );

  const amountCounts = new Map<number, number>();
  for (const transaction of activeTransactions) {
    amountCounts.set(
      transaction.amount,
      (amountCounts.get(transaction.amount) ?? 0) + 1,
    );
  }

  let nominal = 0;
  let nominalCount = 0;
  for (const [amount, count] of amountCounts) {
    if (count > nominalCount || (count === nominalCount && amount > nominal)) {
      nominal = amount;
      nominalCount = count;
    }
  }

  const earliestTransactionYM = activeTransactions.length
    ? activeTransactions
        .map((transaction) => transactionPeriodMonth(transaction))
        .sort()[0]
    : null;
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

  const transactionsByResident = new Map<string, TrackingTransaction[]>();
  for (const transaction of activeTransactions) {
    const residentId = transaction.residentId;
    if (!residentId) continue;
    const list = transactionsByResident.get(residentId) ?? [];
    list.push(transaction);
    transactionsByResident.set(residentId, list);
  }

  let paidCurrentMonth = 0;

  const rows: TrackingRow[] = residents.map((resident) => {
    const residentTransactions =
      transactionsByResident.get(resident.id) ?? [];

    const cells: TrackingCell[] = months.map((month) => {
      const totalPaid = residentTransactions
        .filter(
          (transaction) =>
            transactionPeriodMonth(transaction) === month.key,
        )
        .reduce((sum, transaction) => sum + transaction.amount, 0);
      const beforeStart = !earliestYM || month.key < earliestYM;
      const isFuture = month.key > currentYM;
      const obligated = !beforeStart && !isFuture;

      let status: TrackingCellStatus = "none";
      if (totalPaid > 0) {
        status = "paid";
      } else if (obligated) {
        status = month.isCurrent ? "current" : "unpaid";
      }

      return {
        month: month.key,
        status,
        totalPaid,
        shortLabel: month.shortLabel,
        fullLabel: month.fullLabel,
        obligated,
      };
    });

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
    totalCollected: activeTransactions.reduce(
      (sum, transaction) => sum + transaction.amount,
      0,
    ),
    transactionCount: activeTransactions.length,
    paidCurrentMonth,
    lunasCount: rows.filter((row) => row.isLunas).length,
    arrearsCount: rows.filter((row) => row.arrears > 0).length,
    startMonth: earliestYM,
    startSource,
    months,
    rows,
  };
}
