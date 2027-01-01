import type { CashTransactionType } from "./schema";

export const cashTypeLabels: Record<CashTransactionType, string> = {
  kas_rutin: "Kas Rutin",
  income: "Pemasukan Lain",
  expense: "Pengeluaran",
};

export const cashTypeDescriptions: Record<CashTransactionType, string> = {
  kas_rutin: "Iuran rutin dari warga yang terdaftar.",
  income: "Sumbangan atau pemasukan selain iuran warga.",
  expense: "Belanja dan pengeluaran kas kelompok.",
};

export const cashAddLabels: Record<CashTransactionType, string> = {
  kas_rutin: "Catat Kas Rutin",
  income: "Catat Pemasukan",
  expense: "Catat Pengeluaran",
};
