import type { CashTransactionType } from "../schema";

export type KeuanganTab =
  | "kas"
  | "pemasukan"
  | "pengeluaran"
  | "laporan"
  | "kategori";

export type KeuanganHrefState = {
  page?: number;
  tab?: KeuanganTab;
  dari?: string;
  sampai?: string;
  kategori?: string;
  cari?: string;
  tahun?: string;
  aksi?: string;
  id?: string;
  jenis?: string;
  warga?: string;
  tanggal?: string;
  periode?: string;
  nominal?: string;
};

export function keuanganHref(state: KeuanganHrefState): string {
  const query = new URLSearchParams();

  if (state.tab && state.tab !== "kas") query.set("tab", state.tab);
  if (state.page && state.page > 1) query.set("halaman", String(state.page));
  if (state.dari) query.set("dari", state.dari);
  if (state.sampai) query.set("sampai", state.sampai);
  if (state.kategori) query.set("kategori", state.kategori);
  if (state.cari) query.set("cari", state.cari);
  if (state.tahun) query.set("tahun", state.tahun);
  if (state.aksi) query.set("aksi", state.aksi);
  if (state.id) query.set("id", state.id);
  if (state.jenis) query.set("jenis", state.jenis);
  if (state.warga) query.set("warga", state.warga);
  if (state.tanggal) query.set("tanggal", state.tanggal);
  if (state.periode) query.set("periode", state.periode);
  if (state.nominal) query.set("nominal", state.nominal);

  const value = query.toString();
  return value ? `/keuangan?${value}` : "/keuangan";
}

export function tabToListType(tab: KeuanganTab): CashTransactionType | null {
  if (tab === "kas") return "kas_rutin";
  if (tab === "pemasukan") return "income";
  if (tab === "pengeluaran") return "expense";
  return null;
}
