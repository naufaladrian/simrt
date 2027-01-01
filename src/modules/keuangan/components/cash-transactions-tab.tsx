import Form from "next/form";
import Link from "next/link";

import { AlertTriangleIcon, InboxIcon } from "@/components/layout/icons";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/empty-state";
import {
  NavigationFormStatus,
  NavigationSubmitButton,
} from "@/components/ui/navigation-submit-button";
import { Pagination } from "@/components/ui/pagination";
import { PendingModalLink } from "@/components/ui/url-modal-feedback";
import { formatDateShort, formatMonthYear, formatRupiah } from "@/lib/format";
import { cashAddLabels, cashTypeLabels } from "../labels";
import type { CashCategory, CashTransaction } from "../queries";
import type { CashTransactionType } from "../schema";
import type { CashBookProps } from "./cash-book";
import { keuanganHref, type KeuanganTab } from "./cash-links";
import { CashTracking } from "./cash-tracking";
import { SearchIcon } from "./icons";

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

const inputClass =
  "min-h-11 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm";

type CashTransactionsTabProps = Pick<
  CashBookProps,
  | "tab"
  | "categories"
  | "page"
  | "hasNext"
  | "transactions"
  | "listError"
  | "filters"
  | "canAdd"
  | "today"
  | "tracking"
  | "trackingCategory"
  | "trackingError"
  | "trackingYear"
>;

export function CashTransactionsTab({
  tab,
  listType,
  categories,
  page,
  hasNext,
  transactions,
  listError,
  filters,
  canAdd,
  today,
  tracking,
  trackingCategory,
  trackingError,
  trackingYear,
}: CashTransactionsTabProps & { listType: CashTransactionType }) {
  const baseState = {
    page,
    tab,
    ...filters,
    tahun: tab === "kas" ? String(trackingYear) : undefined,
  };
  const activeCategoriesForList = categories.filter(
    (category) => category.type === listType && category.archivedAt == null,
  );

  return (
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
            loadingTitle={cashAddLabels[listType]}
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
            loadingTitle={cashAddLabels[listType]}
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
