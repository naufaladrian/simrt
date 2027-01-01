import { z } from "zod";

import { parsePage } from "@/lib/pagination";
import { tabToListType, type KeuanganTab } from "./components/cash-links";
import type { CashTransactionType } from "./schema";
import { cashDateSchema, trackingYearSchema } from "./validators";

export type CashSearchParams = Record<string, string | string[] | undefined>;

const tabValues: KeuanganTab[] = [
  "kas",
  "pemasukan",
  "pengeluaran",
  "laporan",
  "kategori",
];

function normalizeTab(value: unknown): KeuanganTab {
  return typeof value === "string" && tabValues.includes(value as KeuanganTab)
    ? (value as KeuanganTab)
    : "kas";
}

function normalizeDate(value: unknown): string {
  if (typeof value !== "string") return "";
  const parsed = cashDateSchema.safeParse(value);
  return parsed.success ? parsed.data : "";
}

function normalizeUuid(value: unknown): string {
  if (typeof value !== "string") return "";
  const parsed = z.uuid().safeParse(value);
  return parsed.success ? parsed.data : "";
}

function normalizeMonth(value: unknown): string {
  if (typeof value !== "string") return "";
  const parsed = z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .safeParse(value);
  return parsed.success ? parsed.data : "";
}

function normalizeType(value: unknown): CashTransactionType | "" {
  return value === "kas_rutin" || value === "income" || value === "expense"
    ? value
    : "";
}

function normalizeSearch(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 100) : "";
}

function normalizeYear(value: unknown, fallback: number): number {
  if (typeof value !== "string" || !/^\d{4}$/.test(value)) return fallback;
  const year = trackingYearSchema.safeParse(Number(value));
  return year.success ? year.data : fallback;
}

function normalizeAmount(value: unknown): number | undefined {
  if (typeof value !== "string" || !/^[1-9]\d{0,9}$/.test(value)) {
    return undefined;
  }
  const amount = Number(value);
  return amount > 0 && amount <= 2_147_483_647 ? amount : undefined;
}

export function parseCashPageParams(params: CashSearchParams, today: string) {
  const tab = normalizeTab(params.tab);
  const dari = normalizeDate(params.dari);
  const sampai = normalizeDate(params.sampai);
  const kategori = normalizeUuid(params.kategori);
  const cari = normalizeSearch(params.cari);
  const aksi = typeof params.aksi === "string" ? params.aksi : "";
  const id = normalizeUuid(params.id);
  const warga = normalizeUuid(params.warga);
  const tanggal = normalizeDate(params.tanggal);
  const periode = normalizeMonth(params.periode);
  const nominal = normalizeAmount(params.nominal);
  const requestedType = normalizeType(params.jenis);
  const page = parsePage(params.halaman);
  const listType = tabToListType(tab);

  const currentYear = Number(today.slice(0, 4));
  const trackingYear = normalizeYear(params.tahun, currentYear);
  const monthStart = `${today.slice(0, 8)}01`;
  const reportRange = {
    startDate: dari || monthStart,
    endDate: sampai || today,
  };

  return {
    tab,
    dari,
    sampai,
    kategori,
    cari,
    aksi,
    hasModalParam: typeof params.aksi === "string",
    id,
    warga,
    tanggal,
    periode,
    nominal,
    requestedType,
    page,
    listType,
    trackingYear,
    reportRange,
  };
}

export function getCashDialogModes(
  { aksi, id }: Pick<ReturnType<typeof parseCashPageParams>, "aksi" | "id">,
  { canAdd, canEdit, canArchive }: {
    canAdd: boolean;
    canEdit: boolean;
    canArchive: boolean;
  },
) {
  const transactionMode =
    aksi === "tambah" && canAdd
      ? "create"
      : aksi === "detail" && id
        ? "detail"
        : aksi === "batal" && id && canArchive
          ? "cancel"
          : null;
  const categoryMode =
    aksi === "kategori-tambah" && canAdd
      ? "create"
      : aksi === "kategori-ubah" && id && canEdit
        ? "edit"
        : aksi === "kategori-arsip" && id && canArchive
          ? "archive"
          : null;

  return { transactionMode, categoryMode } as const;
}
