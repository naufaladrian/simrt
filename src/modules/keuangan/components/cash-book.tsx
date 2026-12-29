"use client";

import { useState, type ReactNode } from "react";
import Form from "next/form";
import Link from "next/link";

import { AlertTriangleIcon, InboxIcon } from "@/components/layout/icons";
import { PageHeader } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import {
  NavigationFormStatus,
  NavigationSubmitButton,
} from "@/components/ui/navigation-submit-button";
import { PendingModalLink } from "@/components/ui/url-modal-feedback";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatDateShort, formatMonthYear, formatRupiah } from "@/lib/format";
import { cashTypeLabels } from "../labels";
import type {
  CashCategory,
  CashReport,
  CashTotals,
  CashTransaction,
} from "../queries";
import type { CashTransactionType } from "../schema";
import type { CompactTracking as CashTrackingData } from "../tracking";
import { CashTracking } from "./cash-tracking";
import { keuanganHref, type KeuanganTab } from "./cash-links";
import { PlusIcon, SearchIcon } from "./icons";
import { ReportActions } from "./report-actions";
import { ReportAnalytics } from "./report-analytics";

const tabs: { id: KeuanganTab; label: string }[] = [
  { id: "kas", label: "Kas Rutin" },
  { id: "pemasukan", label: "Pemasukan" },
  { id: "pengeluaran", label: "Pengeluaran" },
  { id: "laporan", label: "Laporan & Analitik" },
  { id: "kategori", label: "Kategori Kas" },
];

const typeOrder: CashTransactionType[] = ["kas_rutin", "income", "expense"];

const addLabels: Record<CashTransactionType, string> = {
  kas_rutin: "Catat Kas Rutin",
  income: "Catat Pemasukan",
  expense: "Catat Pengeluaran",
};

const addFirstLabels: Record<CashTransactionType, string> = {
  kas_rutin: "Catat Kas Rutin Pertama",
  income: "Catat Pemasukan Pertama",
  expense: "Catat Pengeluaran Pertama",
};

const emptyTitles: Record<CashTransactionType, string> = {
  kas_rutin: "Belum ada setoran kas rutin",
  income: "Belum ada pemasukan lainnya",
  expense: "Belum ada catatan pengeluaran",
};

const allCategoryLabels: Record<CashTransactionType, string> = {
  kas_rutin: "Semua Kategori Kas Rutin",
  income: "Semua Kategori Pemasukan",
  expense: "Semua Kategori Pengeluaran",
};

const categorySectionTitles: Record<CashTransactionType, string> = {
  kas_rutin: "Kategori Kas Rutin",
  income: "Kategori Pemasukan Lainnya",
  expense: "Kategori Pengeluaran",
};

const inputClass =
  "min-h-11 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm";
const expenseButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-transparent bg-expense px-4 py-2.5 text-sm font-semibold whitespace-nowrap text-white transition-colors hover:bg-expense/90 active:bg-expense/80";
const presetClass =
  "inline-flex min-h-11 items-center rounded-full border border-neutral-300 px-3 py-1.5 text-xs font-semibold transition-colors hover:border-brand-600 hover:bg-brand-50";

function tabToListType(tab: KeuanganTab): CashTransactionType | null {
  if (tab === "kas") return "kas_rutin";
  if (tab === "pemasukan") return "income";
  if (tab === "pengeluaran") return "expense";
  return null;
}

function monthStartOffset(today: string, offset: number): string {
  const [year, month] = today.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function monthEndOffset(today: string, offset: number): string {
  const [year, month] = today.split("-").map(Number);
  const date = new Date(Date.UTC(year, month + offset, 0));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export type CashBookProps = {
  tab: KeuanganTab;
  orgName: string;
  groupName: string;
  summary: CashTotals;
  categories: CashCategory[];
  page: number;
  hasNext: boolean;
  transactions: CashTransaction[] | null;
  listError: string | null;
  report: CashReport | null;
  reportError: string | null;
  filters: { dari: string; sampai: string; kategori: string; cari: string };
  reportRange: { startDate: string; endDate: string };
  canAdd: boolean;
  canEdit: boolean;
  canArchive: boolean;
  canExport: boolean;
  today: string;
  tracking: CashTrackingData | null;
  trackingCategory?: CashCategory;
  trackingError: string | null;
  trackingYear: number;
};

export function CashBook({
  tab,
  orgName,
  groupName,
  summary,
  categories,
  page, hasNext,
  transactions,
  listError,
  report,
  reportError,
  filters,
  reportRange,
  canAdd,
  canEdit,
  canArchive,
  canExport,
  today,
  tracking,
  trackingCategory,
  trackingError,
  trackingYear,
}: CashBookProps) {
  const [contentNavigation, setContentNavigation] = useState<{
    from: string;
    target: string;
  } | null>(null);
  const contentKey =
    tab === "laporan"
      ? `laporan:${reportRange.startDate}:${reportRange.endDate}`
      : tab;
  const isContentLoading =
    contentNavigation !== null &&
    contentNavigation.from === contentKey &&
    contentNavigation.target !== contentKey;
  const contentStatus = contentNavigation?.target.startsWith("laporan:")
    ? "Memuat laporan kas…"
    : "Memuat data keuangan…";
  const listType = tabToListType(tab);
  const baseState = {
    page,
    tab,
    dari: filters.dari,
    sampai: filters.sampai,
    kategori: filters.kategori,
    cari: filters.cari,
    tahun: tab === "kas" ? String(trackingYear) : undefined,
  };

  let headerAction: ReactNode = null;
  if (listType && canAdd) {
    headerAction = (
      <PendingModalLink
        href={keuanganHref({
          tab,
          tahun: tab === "kas" ? String(trackingYear) : undefined,
          aksi: "tambah",
          jenis: listType,
        })}
        className={cn(
          listType === "expense"
            ? expenseButtonClass
            : buttonClasses("primary", "whitespace-nowrap"),
          "w-full print:hidden sm:w-auto",
        )}
        scroll={false}
        loadingTitle={addLabels[listType]}
        closeHref={keuanganHref({ tab, tahun: tab === "kas" ? String(trackingYear) : undefined })}
      >
        <PlusIcon className="size-5" />
        {addLabels[listType]}
      </PendingModalLink>
    );
  }

  const activeCategoriesForList = listType
    ? categories.filter(
        (category) =>
          category.type === listType && category.archivedAt == null,
      )
    : [];

  return (
    <section className="space-y-5" aria-busy={isContentLoading}>
      <PageHeader
        title={`Keuangan ${orgName}`}
        description={`Kelola iuran, pemasukan, pengeluaran, dan laporan kas ${groupName}.`}
        actions={headerAction}
      />

      {tab !== "laporan" && (
        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
          <div className="rounded-md border border-neutral-200 bg-white p-3 sm:p-4">
            <p className="text-xs font-medium text-neutral-600">
              Saldo Kas {groupName}
            </p>
            <p className="mt-1 text-base font-bold text-neutral-900 tabular-nums sm:text-xl">
              {formatRupiah(summary.balance)}
            </p>
          </div>
          <div className="rounded-md border border-neutral-200 bg-white p-3 sm:p-4">
            <p className="text-xs font-medium text-neutral-600">
              Total Kas Rutin
            </p>
            <p className="mt-1 text-base font-bold text-income tabular-nums sm:text-xl">
              + {formatRupiah(summary.totalKasRutin)}
            </p>
          </div>
          <div className="rounded-md border border-neutral-200 bg-white p-3 sm:p-4">
            <p className="text-xs font-medium text-neutral-600">
              Pemasukan Lainnya
            </p>
            <p className="mt-1 text-base font-bold text-income tabular-nums sm:text-xl">
              + {formatRupiah(summary.totalIncome)}
            </p>
          </div>
          <div className="rounded-md border border-neutral-200 bg-white p-3 sm:p-4">
            <p className="text-xs font-medium text-neutral-600">
              Total Pengeluaran
            </p>
            <p className="mt-1 text-base font-bold text-expense tabular-nums sm:text-xl">
              − {formatRupiah(summary.totalExpense)}
            </p>
          </div>
        </div>
      )}

      <nav
        aria-label="Bagian buku kas"
        className="flex gap-2 overflow-x-auto border-b border-neutral-200 print:hidden"
      >
        {tabs.map((item) => (
          <Link
            key={item.id}
            href={keuanganHref({ tab: item.id })}
            aria-current={tab === item.id ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center border-b-2 px-4 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors",
              tab === item.id
                ? item.id === "pengeluaran"
                  ? "border-expense text-expense"
                  : "border-brand-700 text-brand-700"
                : "border-transparent text-neutral-600 hover:text-neutral-900",
            )}
            scroll={false}
            onNavigate={() =>
              setContentNavigation({ from: contentKey, target: item.id })
            }
          >
            {item.label}
          </Link>
        ))}
      </nav>

      {isContentLoading ? (
        <LoadingOverlay label={contentStatus} />
      ) : null}

      {listType && (
        <div className="space-y-4">
          {listType === "kas_rutin" ? (
            trackingError ? (
              <p
                role="alert"
                className="rounded-md bg-danger-bg p-4 text-sm text-danger"
              >
                {trackingError}
              </p>
            ) : tracking && trackingCategory ? (
              <CashTracking
                key={`${trackingCategory.id}-${tracking.year}`}
                tracking={tracking}
                today={today}
                canAdd={canAdd && trackingCategory.archivedAt == null}
                categories={categories.filter(
                  (category) => category.type === "kas_rutin",
                )}
                filters={{
                  dari: filters.dari,
                  sampai: filters.sampai,
                  kategori: trackingCategory.id,
                  cari: filters.cari,
                }}
              />
            ) : (
              <EmptyState
                title="Belum ada kategori iuran"
                description="Tambahkan kategori kas rutin untuk melihat pembayaran iuran per warga."
              />
            )
          ) : (
            <ListInfoBanner type={listType} transactions={transactions} />
          )}

          <h2
            className={cn(
              "text-lg font-bold text-neutral-900",
              listType !== "kas_rutin" && "sr-only",
            )}
          >
            {listType === "kas_rutin"
              ? "Riwayat Setoran Kas Rutin"
              : `Riwayat ${cashTypeLabels[listType]}`}
          </h2>

          <ListFilterForm
            tab={tab}
            listType={listType}
            categories={categories}
            filters={filters}
            year={trackingYear}
          />

          {activeCategoriesForList.length === 0 && (
            <div
              role="status"
              className="flex flex-col gap-3 rounded-md border border-warning/30 bg-warning-bg p-4 text-sm text-warning sm:flex-row sm:items-center sm:justify-between"
            >
              <p>
                Belum ada kategori aktif untuk {cashTypeLabels[listType]}.
                Buat kategori pertama agar transaksi dapat dicatat.
              </p>
              {canAdd && (
                <PendingModalLink
                  href={keuanganHref({
                    tab: "kategori",
                    aksi: "kategori-tambah",
                    jenis: listType,
                  })}
                  className={buttonClasses("secondary", "shrink-0 print:hidden")}
                  scroll={false}
                  loadingTitle="Tambah Kategori"
                  closeHref={keuanganHref({ tab })}
                >
                  Buat Kategori
                </PendingModalLink>
              )}
            </div>
          )}

          {listError ? (
            <p
              role="alert"
              className="rounded-md bg-danger-bg p-4 text-sm text-danger"
            >
              {listError}
            </p>
          ) : transactions && transactions.length > 0 ? (
            <TransactionList
              transactions={transactions}
              baseState={baseState}
            />
          ) : (
            <ListEmptyState
              listType={listType}
              filters={filters}
              activeCategoryCount={activeCategoriesForList.length}
              canAdd={canAdd}
              year={trackingYear}
            />
          )}
          {!listError && <Pagination
            page={page}
            previous={keuanganHref({ ...baseState, page: page - 1 })}
            next={hasNext ? keuanganHref({ ...baseState, page: page + 1 }) : null}
          />}
        </div>
      )}

      {tab === "laporan" && (
        <div className="space-y-4">
          {report && (
            <h2 className="text-base font-bold text-neutral-900 sm:text-lg">
              Laporan Kas {groupName} · {formatDateShort(report.startDate)} –{" "}
              {formatDateShort(report.endDate)}
            </h2>
          )}

          <Form
            key={`${reportRange.startDate}-${reportRange.endDate}`}
            action="/keuangan"
            className="space-y-3 rounded-md border border-neutral-200 bg-white p-4 print:hidden"
            scroll={false}
          >
            <input type="hidden" name="tab" value="laporan" />
            <div className="flex flex-wrap gap-2">
              <Link
                href={keuanganHref({
                  tab: "laporan",
                  dari: monthStartOffset(today, 0),
                  sampai: today,
                })}
                className={presetClass}
                scroll={false}
                onNavigate={() =>
                  setContentNavigation({
                    from: contentKey,
                    target: `laporan:${monthStartOffset(today, 0)}:${today}`,
                  })
                }
              >
                Bulan ini
              </Link>
              <Link
                href={keuanganHref({
                  tab: "laporan",
                  dari: monthStartOffset(today, -1),
                  sampai: monthEndOffset(today, -1),
                })}
                className={presetClass}
                scroll={false}
                onNavigate={() =>
                  setContentNavigation({
                    from: contentKey,
                    target: `laporan:${monthStartOffset(today, -1)}:${monthEndOffset(today, -1)}`,
                  })
                }
              >
                Bulan lalu
              </Link>
              <Link
                href={keuanganHref({
                  tab: "laporan",
                  dari: monthStartOffset(today, -2),
                  sampai: today,
                })}
                className={presetClass}
                scroll={false}
                onNavigate={() =>
                  setContentNavigation({
                    from: contentKey,
                    target: `laporan:${monthStartOffset(today, -2)}:${today}`,
                  })
                }
              >
                3 bulan terakhir
              </Link>
            </div>

            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div className="grid max-w-md flex-1 grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="report-start"
                    className="text-xs font-semibold text-neutral-700"
                  >
                    Dari tanggal
                  </label>
                  <input
                    id="report-start"
                    name="dari"
                    type="date"
                    defaultValue={reportRange.startDate}
                    className={inputClass}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="report-end"
                    className="text-xs font-semibold text-neutral-700"
                  >
                    Sampai tanggal
                  </label>
                  <input
                    id="report-end"
                    name="sampai"
                    type="date"
                    defaultValue={reportRange.endDate}
                    className={inputClass}
                    required
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <NavigationSubmitButton pendingLabel="Memuat laporan…">
                  Tampilkan Laporan
                </NavigationSubmitButton>
                {report && (
                  <ReportActions report={report} canExport={canExport} />
                )}
              </div>
            </div>
            <NavigationFormStatus label="Memuat laporan…" />
          </Form>

          {reportError ? (
            <p
              role="alert"
              className="rounded-md bg-danger-bg p-4 text-sm text-danger"
            >
              {reportError}
            </p>
          ) : report ? (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-md border border-neutral-200 bg-white p-4">
                  <p className="text-xs text-neutral-600">Saldo Awal</p>
                  <p className="mt-1 text-lg font-bold text-neutral-900 tabular-nums">
                    {formatRupiah(report.openingBalance)}
                  </p>
                  <p className="mt-1 text-xs text-neutral-500">
                    Sebelum {formatDateShort(report.startDate)}
                  </p>
                </div>
                <div className="rounded-md border border-neutral-200 bg-white p-4">
                  <p className="text-xs text-neutral-600">
                    Total Masuk (Kas Rutin + Lainnya)
                  </p>
                  <p className="mt-1 text-lg font-bold text-income tabular-nums">
                    + {formatRupiah(report.totalIn)}
                  </p>
                  <p className="mt-1 text-xs text-neutral-500 tabular-nums">
                    Iuran {formatRupiah(report.totalKasRutin)} · Lain{" "}
                    {formatRupiah(report.totalIncome)}
                  </p>
                </div>
                <div className="rounded-md border border-neutral-200 bg-white p-4">
                  <p className="text-xs text-neutral-600">Total Keluar</p>
                  <p className="mt-1 text-lg font-bold text-expense tabular-nums">
                    − {formatRupiah(report.totalOut)}
                  </p>
                  <p className="mt-1 text-xs text-neutral-500 tabular-nums">
                    {report.transactionCount} transaksi aktif
                  </p>
                </div>
                <div className="rounded-md border border-brand-200 bg-brand-50 p-4">
                  <p className="text-xs font-semibold text-brand-900">
                    Saldo Akhir
                  </p>
                  <p className="mt-1 text-lg font-bold text-brand-900 tabular-nums">
                    {formatRupiah(report.closingBalance)}
                  </p>
                  <p className="mt-1 text-xs text-brand-800">
                    Per {formatDateShort(report.endDate)}
                  </p>
                </div>
              </div>

              <ReportAnalytics report={report} />

              <section className="space-y-3">
                <h2 className="text-lg font-bold text-neutral-900">
                  Rincian per Kategori
                </h2>
                {report.byCategory.length === 0 ? (
                  <EmptyState
                    icon={<InboxIcon className="size-6" />}
                    title="Belum ada transaksi pada periode ini"
                    description="Pilih rentang tanggal lain atau catat transaksi baru."
                  />
                ) : (
                  <Table
                    caption={`Rincian transaksi per kategori periode ${formatDateShort(report.startDate)} sampai ${formatDateShort(report.endDate)}`}
                  >
                    <THead>
                      <TR>
                        <TH>Kategori</TH>
                        <TH>Jenis</TH>
                        <TH className="text-right">Jumlah</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {report.byCategory.map((row) => (
                        <TR
                          key={`${row.type}-${row.categoryId}`}
                          className="even:bg-neutral-50/60"
                        >
                          <TD className="font-semibold wrap-anywhere text-neutral-900">
                            {row.categoryName}
                          </TD>
                          <TD>{cashTypeLabels[row.type]}</TD>
                          <TD
                            className={cn(
                              "text-right font-semibold whitespace-nowrap tabular-nums",
                              row.type === "expense"
                                ? "text-expense"
                                : "text-income",
                            )}
                          >
                            {row.type === "expense" ? "−" : "+"}{" "}
                            {formatRupiah(row.total)}
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                )}
              </section>
            </div>
          ) : null}
        </div>
      )}

      {tab === "kategori" && (
        <CategoryPanel
          categories={categories}
          canAdd={canAdd}
          canEdit={canEdit}
          canArchive={canArchive}
        />
      )}
    </section>
  );
}

function ListInfoBanner({
  type,
  transactions,
}: {
  type: CashTransactionType;
  transactions: CashTransaction[] | null;
}) {
  const total = (transactions ?? [])
    .filter((transaction) => transaction.cancelledAt == null)
    .reduce((sum, transaction) => sum + transaction.amount, 0);

  if (type === "income") {
    return (
      <div className="flex flex-col justify-between gap-2 rounded-md border border-brand-200 bg-brand-50 p-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-bold text-brand-900">
            Pemasukan di Luar Kas Rutin
          </h2>
          <p className="text-xs text-neutral-700">
            Untuk mencatat sumbangan, dana bantuan/hibah, atau pemasukan umum
            tanpa perlu memilih data warga.
          </p>
        </div>
        <p className="shrink-0 text-lg font-bold text-income tabular-nums">
          Total halaman ini: + {formatRupiah(total)}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col justify-between gap-2 rounded-md border border-expense/30 bg-expense-bg/60 p-4 sm:flex-row sm:items-center">
      <div>
        <h2 className="text-base font-bold text-expense">
          Buku Pengeluaran RT
        </h2>
        <p className="text-xs text-neutral-700">
          Seluruh belanja operasional, kebersihan, keamanan, dan kegiatan
          dicatat khusus di bagian ini.
        </p>
      </div>
      <p className="shrink-0 text-lg font-bold text-expense tabular-nums">
        Total halaman ini: − {formatRupiah(total)}
      </p>
    </div>
  );
}

function ListFilterForm({
  tab,
  listType,
  categories,
  filters,
  year,
}: {
  tab: KeuanganTab;
  listType: CashTransactionType;
  categories: CashCategory[];
  filters: { dari: string; sampai: string; kategori: string; cari: string };
  year: number;
}) {
  const hasFilters = Boolean(
    filters.dari || filters.sampai || filters.kategori || filters.cari,
  );
  const searchLabel =
    listType === "kas_rutin"
      ? "Cari nama atau alamat warga"
      : listType === "income"
        ? "Cari sumber pemasukan atau catatan"
        : "Cari nama pengeluaran atau catatan";

  return (
    <Form
      key={`${tab}-${filters.dari}-${filters.sampai}-${filters.kategori}-${filters.cari}-${year}`}
      action="/keuangan"
      className="rounded-md border border-neutral-200 bg-white p-4 print:hidden"
      scroll={false}
    >
      {tab !== "kas" && <input type="hidden" name="tab" value={tab} />}
      {tab === "kas" && (
        <input type="hidden" name="tahun" value={String(year)} />
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-12 xl:items-end">
        <div className="relative sm:col-span-2 xl:col-span-3">
          <label htmlFor="cash-filter-search" className="sr-only">
            {searchLabel}
          </label>
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-neutral-500" />
          <input
            id="cash-filter-search"
            name="cari"
            type="search"
            defaultValue={filters.cari}
            placeholder={searchLabel}
            aria-label={searchLabel}
            className="min-h-11 w-full rounded-md border border-neutral-300 bg-white pr-3 pl-11 text-sm"
          />
        </div>

        <div className="space-y-1 xl:col-span-3">
          <label
            htmlFor="cash-filter-category"
            className="sr-only"
          >
            Kategori
          </label>
          <select
            id="cash-filter-category"
            name="kategori"
            defaultValue={filters.kategori}
            aria-label="Kategori"
            className={inputClass}
          >
            <option value="">{allCategoryLabels[listType]}</option>
            {categories
              .filter((category) => category.type === listType)
              .map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                  {category.archivedAt ? " (arsip)" : ""}
                </option>
              ))}
          </select>
        </div>

        <div className="space-y-1 xl:col-span-2">
          <label
            htmlFor="cash-filter-start"
            className="text-xs font-semibold text-neutral-700"
          >
            Dari tanggal
          </label>
          <input
            id="cash-filter-start"
            name="dari"
            type="date"
            defaultValue={filters.dari}
            className={inputClass}
          />
        </div>
        <div className="space-y-1 xl:col-span-2">
          <label
            htmlFor="cash-filter-end"
            className="text-xs font-semibold text-neutral-700"
          >
            Sampai tanggal
          </label>
          <input
            id="cash-filter-end"
            name="sampai"
            type="date"
            defaultValue={filters.sampai}
            className={inputClass}
          />
        </div>

        <div className="flex flex-wrap gap-2 xl:col-span-2">
          <NavigationSubmitButton
            pendingLabel="Memuat…"
            className="flex-1 whitespace-nowrap"
          >
            Terapkan Filter
          </NavigationSubmitButton>
          {hasFilters && (
            <Link
              href={keuanganHref({
                tab,
                tahun: tab === "kas" ? String(year) : undefined,
              })}
              className={buttonClasses("secondary", "whitespace-nowrap")}
              scroll={false}
            >
              Hapus Filter
            </Link>
          )}
        </div>
      </div>
      <NavigationFormStatus label="Memuat transaksi…" />
    </Form>
  );
}

function TransactionList({
  transactions,
  baseState,
}: {
  transactions: CashTransaction[];
  baseState: {
    tab: KeuanganTab;
    dari: string;
    sampai: string;
    kategori: string;
    cari: string;
    tahun: string | undefined;
  };
}) {
  return (
    <ul
      className="divide-y divide-neutral-200 overflow-hidden rounded-md border border-neutral-200 bg-white"
      aria-label="Daftar riwayat transaksi"
    >
      {transactions.map((transaction) => {
        const cancelled = transaction.cancelledAt != null;
        const expense = transaction.type === "expense";
        const detailHref = keuanganHref({
          ...baseState,
          aksi: "detail",
          id: transaction.id,
        });

        return (
          <li key={transaction.id}>
            <PendingModalLink
              href={detailHref}
              className="flex min-w-0 items-center justify-between gap-3 p-4 transition-colors hover:bg-neutral-50"
              aria-label={`Lihat detail transaksi ${transaction.description}`}
              scroll={false}
              prefetch={false}
              loadingTitle="Detail Transaksi"
              closeHref={keuanganHref(baseState)}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={cn(
                    "grid size-10 shrink-0 place-items-center rounded-full",
                    expense
                      ? "bg-expense-bg text-expense"
                      : "bg-income-bg text-income",
                  )}
                  aria-hidden="true"
                >
                  {expense ? (
                    <span className="text-lg font-bold">↑</span>
                  ) : (
                    <span className="text-lg font-bold">↓</span>
                  )}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p
                      className={cn(
                        "font-semibold wrap-anywhere",
                        cancelled
                          ? "text-neutral-500 line-through"
                          : "text-neutral-900",
                      )}
                    >
                      {transaction.description}
                    </p>
                    {cancelled && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-neutral-200 px-2 py-0.5 text-xs font-semibold text-neutral-700">
                        <AlertTriangleIcon className="size-3.5" />
                        Dibatalkan
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-neutral-600 wrap-anywhere">
                    {transaction.categoryName}
                    {transaction.categoryArchivedAt
                      ? " (kategori arsip)"
                      : ""}{" "}
                    · {formatDateShort(transaction.transactionDate)}
                  </p>
                  {transaction.residentName && (
                    <p className="mt-0.5 text-xs text-neutral-600 wrap-anywhere">
                      Warga: {transaction.residentName}
                    </p>
                  )}
                  {transaction.type === "kas_rutin" && transaction.periodMonth && (
                    <p className="mt-0.5 text-xs font-medium text-brand-700 wrap-anywhere">
                      Iuran {formatMonthYear(transaction.periodMonth.slice(0, 7))}
                    </p>
                  )}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <p
                  className={cn(
                    "font-bold tabular-nums",
                    cancelled
                      ? "text-neutral-500 line-through"
                      : expense
                        ? "text-expense"
                        : "text-income",
                  )}
                >
                  {expense ? "−" : "+"} {formatRupiah(transaction.amount)}
                </p>
                <p className="text-xs text-neutral-500">
                  {cashTypeLabels[transaction.type]}
                </p>
              </div>
            </PendingModalLink>
          </li>
        );
      })}
    </ul>
  );
}

function ListEmptyState({
  listType,
  filters,
  activeCategoryCount,
  canAdd,
  year,
}: {
  listType: CashTransactionType;
  filters: { dari: string; sampai: string; kategori: string; cari: string };
  activeCategoryCount: number;
  canAdd: boolean;
  year: number;
}) {
  const hasFilters = Boolean(
    filters.dari || filters.sampai || filters.kategori || filters.cari,
  );

  return (
    <EmptyState
      icon={<InboxIcon className="size-6" />}
      title={
        hasFilters
          ? "Transaksi tidak ditemukan"
          : emptyTitles[listType]
      }
      description={
        hasFilters
          ? "Ubah kata kunci, tanggal, atau kategori filter untuk melihat transaksi lain."
          : activeCategoryCount === 0
            ? "Buat kategori terlebih dahulu sebelum mencatat transaksi."
            : "Transaksi yang dicatat akan tampil di sini."
      }
      action={
        hasFilters ? (
          <Link
            href={keuanganHref({
              tab: tabToListTypeFromType(listType),
              tahun:
                listType === "kas_rutin" ? String(year) : undefined,
            })}
            className={buttonClasses("secondary", "print:hidden")}
            scroll={false}
          >
            Hapus Filter
          </Link>
        ) : canAdd && activeCategoryCount === 0 ? (
          <PendingModalLink
            href={keuanganHref({
              tab: "kategori",
              aksi: "kategori-tambah",
              jenis: listType,
            })}
            className={buttonClasses("secondary", "print:hidden")}
            scroll={false}
            loadingTitle={addLabels[listType]}
            closeHref={keuanganHref({ tab: tabToListTypeFromType(listType) })}
          >
            Buat Kategori Pertama
          </PendingModalLink>
        ) : canAdd ? (
          <PendingModalLink
            href={keuanganHref({
              tab: tabToListTypeFromType(listType),
              tahun:
                listType === "kas_rutin" ? String(year) : undefined,
              aksi: "tambah",
              jenis: listType,
            })}
            className={buttonClasses("secondary", "print:hidden")}
            scroll={false}
            loadingTitle={addLabels[listType]}
            closeHref={keuanganHref({ tab: tabToListTypeFromType(listType) })}
          >
            {addFirstLabels[listType]}
          </PendingModalLink>
        ) : undefined
      }
    />
  );
}

function tabToListTypeFromType(type: CashTransactionType): KeuanganTab {
  if (type === "kas_rutin") return "kas";
  if (type === "income") return "pemasukan";
  return "pengeluaran";
}

function CategoryPanel({
  categories,
  canAdd,
  canEdit,
  canArchive,
}: {
  categories: CashCategory[];
  canAdd: boolean;
  canEdit: boolean;
  canArchive: boolean;
}) {
  const archivedCategories = categories.filter(
    (category) => category.archivedAt != null,
  );

  return (
    <div className="space-y-5">
      <h2 className="sr-only">Kategori Kas</h2>
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <p className="text-sm text-neutral-600">
          Kategori nonaktif tidak muncul saat mencatat transaksi baru, tetapi
          tetap terbaca di transaksi lama.
        </p>
        {canAdd && (
          <PendingModalLink
            href={keuanganHref({ tab: "kategori", aksi: "kategori-tambah" })}
            className={buttonClasses("primary", "w-full shrink-0 sm:w-auto print:hidden")}
            scroll={false}
            loadingTitle="Tambah Kategori"
            closeHref={keuanganHref({ tab: "kategori" })}
          >
            <PlusIcon className="size-4" />
            Tambah Kategori
          </PendingModalLink>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {typeOrder.map((type) => {
          const activeItems = categories.filter(
            (category) =>
              category.type === type && category.archivedAt == null,
          );

          return (
            <section
              key={type}
              className="rounded-md border border-neutral-200 bg-white p-4"
            >
              <h3 className="mb-3 font-bold text-neutral-900">
                {categorySectionTitles[type]}
              </h3>
              {activeItems.length === 0 ? (
                <p className="py-2 text-sm text-neutral-600">
                  Belum ada kategori aktif.
                </p>
              ) : (
                <ul className="divide-y divide-neutral-200">
                  {activeItems.map((category) => (
                    <li
                      key={category.id}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium wrap-anywhere text-neutral-900">
                          {category.name}
                        </p>
                        {category.type === "kas_rutin" && (
                          <p className="text-xs text-neutral-500 wrap-anywhere">
                            {category.metadata.duesStartMonth
                              ? `Mulai ditagih ${formatMonthYear(category.metadata.duesStartMonth)}`
                              : "Mulai ikut setoran pertama"}
                          </p>
                        )}
                      </div>
                      <span className="flex shrink-0 items-center gap-2">
                        {canEdit && (
                          <PendingModalLink
                            href={keuanganHref({
                              tab: "kategori",
                              aksi: "kategori-ubah",
                              id: category.id,
                            })}
                            className="inline-flex min-h-11 items-center px-2 text-xs font-semibold text-brand-700 hover:underline print:hidden"
                            aria-label={`Ubah kategori ${category.name}`}
                            scroll={false}
                            prefetch={false}
                            loadingTitle="Ubah Kategori"
                            closeHref={keuanganHref({ tab: "kategori" })}
                          >
                            Ubah
                          </PendingModalLink>
                        )}
                        {canArchive ? (
                          <PendingModalLink
                            href={keuanganHref({
                              tab: "kategori",
                              aksi: "kategori-arsip",
                              id: category.id,
                            })}
                            className="inline-flex min-h-11 items-center rounded-full bg-success-bg px-2.5 text-xs font-semibold text-success transition-colors hover:bg-success/15 print:hidden"
                            aria-label={`Arsipkan kategori ${category.name}`}
                            title="Klik untuk mengarsipkan kategori"
                            scroll={false}
                            prefetch={false}
                            loadingTitle="Arsipkan Kategori"
                            closeHref={keuanganHref({ tab: "kategori" })}
                          >
                            Aktif
                          </PendingModalLink>
                        ) : (
                          <span className="inline-flex min-h-11 items-center rounded-full bg-success-bg px-2.5 text-xs font-semibold text-success">
                            Aktif
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {archivedCategories.length > 0 && (
        <section className="rounded-md border border-neutral-200 bg-neutral-100 p-4">
          <h3 className="mb-2 text-sm font-bold text-neutral-800">
            Kategori Nonaktif
          </h3>
          <ul className="divide-y divide-neutral-200">
            {archivedCategories.map((category) => (
              <li
                key={category.id}
                className="flex flex-col gap-1 py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="wrap-anywhere text-neutral-600">
                    {category.name} ({cashTypeLabels[category.type]})
                  </p>
                  {category.type === "kas_rutin" && (
                    <p className="text-xs text-neutral-500 wrap-anywhere">
                      {category.metadata.duesStartMonth
                        ? `Mulai ditagih ${formatMonthYear(category.metadata.duesStartMonth)}`
                        : "Mulai ikut setoran pertama"}
                    </p>
                  )}
                  {category.archiveReason && (
                    <p className="text-xs text-neutral-500 wrap-anywhere">
                      Alasan: {category.archiveReason}
                    </p>
                  )}
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 self-start rounded-full bg-neutral-200 px-2.5 py-1 text-xs font-semibold text-neutral-700 sm:self-auto">
                  <AlertTriangleIcon className="size-3.5" />
                  Diarsipkan
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
