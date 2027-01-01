"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { PendingModalLink } from "@/components/ui/url-modal-feedback";
import { formatRupiah } from "@/lib/format";
import { cashAddLabels } from "../labels";
import type {
  CashCategory,
  CashReport,
  CashTotals,
  CashTransaction,
} from "../queries";
import type { TrackingPage as CashTrackingData } from "../tracking";
import { CashCategoriesTab } from "./cash-categories-tab";
import { keuanganHref, tabToListType, type KeuanganTab } from "./cash-links";
import { CashReportTab } from "./cash-report-tab";
import { CashTransactionsTab } from "./cash-transactions-tab";
import { PlusIcon } from "./icons";

const tabs: { id: KeuanganTab; label: string }[] = [
  { id: "kas", label: "Kas Rutin" },
  { id: "pemasukan", label: "Pemasukan" },
  { id: "pengeluaran", label: "Pengeluaran" },
  { id: "laporan", label: "Laporan & Analitik" },
  { id: "kategori", label: "Kategori Kas" },
];

const expenseButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-transparent bg-expense px-4 py-2.5 text-sm font-semibold whitespace-nowrap text-white transition-colors hover:bg-expense/90 active:bg-expense/80";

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
  page,
  hasNext,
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
        loadingTitle={cashAddLabels[listType]}
        closeHref={keuanganHref({ tab, tahun: tab === "kas" ? String(trackingYear) : undefined })}
      >
        <PlusIcon className="size-5" />
        {cashAddLabels[listType]}
      </PendingModalLink>
    );
  }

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
        <CashTransactionsTab
          tab={tab}
          listType={listType}
          categories={categories}
          page={page}
          hasNext={hasNext}
          transactions={transactions}
          listError={listError}
          filters={filters}
          canAdd={canAdd}
          today={today}
          tracking={tracking}
          trackingCategory={trackingCategory}
          trackingError={trackingError}
          trackingYear={trackingYear}
        />
      )}

      {tab === "laporan" && (
        <CashReportTab
          groupName={groupName}
          today={today}
          report={report}
          reportError={reportError}
          reportRange={reportRange}
          canExport={canExport}
          onRangeNavigate={(target) => setContentNavigation({ from: contentKey, target })}
        />
      )}

      {tab === "kategori" && (
        <CashCategoriesTab
          categories={categories}
          canAdd={canAdd}
          canEdit={canEdit}
          canArchive={canArchive}
        />
      )}
    </section>
  );
}
