import { parsePage } from "@/lib/pagination";
import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";

import { PageHeader } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { UrlModalReady } from "@/components/ui/url-modal-feedback";
import { can, getSessionPermissions } from "@/lib/permissions";
import { requireSession } from "@/lib/session";
import { getSessionGroupName } from "@/modules/auth/queries";
import { PaymentProvider } from "@/modules/keuangan/components/payment-provider";
import { CashBook } from "@/modules/keuangan/components/cash-book";
import {
  keuanganHref,
  type KeuanganTab,
} from "@/modules/keuangan/components/cash-links";
import { CategoryDialog } from "@/modules/keuangan/components/category-dialog";
import { TransactionDialog } from "@/modules/keuangan/components/transaction-dialog";
import {
  getCashOrganizationName,
  getCashReport,
  getCashSummary,
  getTransaction,
  listActiveResidents,
  listCashCategories,
  listResidentOptions,
  listTrackingTransactions,
  listTransactionPage,
} from "@/modules/keuangan/queries";
import type { CashTransactionType } from "@/modules/keuangan/schema";
import { buildCashTracking, compactTracking, type CashTracking as CashTrackingData } from "@/modules/keuangan/tracking";
import { cashDateSchema, trackingYearSchema } from "@/modules/keuangan/validators";

export const metadata: Metadata = { title: "Keuangan" };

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

function tabToListType(tab: KeuanganTab): CashTransactionType | null {
  if (tab === "kas") return "kas_rutin";
  if (tab === "pemasukan") return "income";
  if (tab === "pengeluaran") return "expense";
  return null;
}

function resultMessage(result: {
  error: string;
  fieldErrors?: Record<string, string[]>;
}): string {
  if (result.fieldErrors) {
    const first = Object.values(result.fieldErrors).flat()[0];
    if (first) return first;
  }
  return result.error;
}

export default async function KeuanganPage({
  searchParams,
}: PageProps<"/keuangan">) {
  const params = await searchParams;
  const session = await requireSession();
  const [permissions, groupName] = await Promise.all([
    getSessionPermissions(session),
    getSessionGroupName(session),
  ]);

  if (!permissions || !can(permissions, "keuangan", "lihat")) {
    return (
      <div className="space-y-5">
        <PageHeader title="Keuangan" description={groupName} />
        <EmptyState
          title="Akses keuangan dibatasi"
          description="Anda tidak memiliki izin untuk melihat buku kas."
        />
      </div>
    );
  }

  const canAdd = can(permissions, "keuangan", "tambah");
  const canEdit = can(permissions, "keuangan", "ubah");
  const canArchive = can(permissions, "keuangan", "arsip");
  const canExport = can(permissions, "keuangan", "ekspor");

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

  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
  const currentYear = Number(today.slice(0, 4));
  const trackingYear = normalizeYear(params.tahun, currentYear);
  const monthStart = `${today.slice(0, 8)}01`;
  const reportRange = {
    startDate: dari || monthStart,
    endDate: sampai || today,
  };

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

  const optionsPromise = transactionMode === "create" ? listResidentOptions({}) : null;
  const categoriesPromise = listCashCategories({});
  const trackingCategoryPromise = categoriesPromise.then((result) => {
    if (tab !== "kas" || !result.ok) return undefined;
    const categories = result.data.filter((category) => category.type === "kas_rutin");
    // Daftar kategori diurutkan dengan kategori aktif terlebih dahulu.
    return categories.find((category) => category.id === kategori) ?? categories[0];
  });

  const [
    orgNameResult,
    summaryResult,
    categoriesResult,
    listResult,
    reportResult,
    residentsResult,
    detailResult,
    trackingCategory,
    trackingResidentsResult,
    trackingTransactionsResult,
  ] = await Promise.all([
    getCashOrganizationName({}),
    getCashSummary({}),
    categoriesPromise,
    listType
      ? listTransactionPage({
          page,
          type: listType,
          startDate: dari || undefined,
          endDate: sampai || undefined,
          categoryId: kategori || undefined,
          search: cari || undefined,
        })
      : Promise.resolve(null),
    tab === "laporan"
      ? getCashReport({
          startDate: reportRange.startDate,
          endDate: reportRange.endDate,
        })
      : Promise.resolve(null),
    optionsPromise,
    (transactionMode === "detail" || transactionMode === "cancel") && id
      ? getTransaction({ id })
      : Promise.resolve(null),
    trackingCategoryPromise,
    trackingCategoryPromise.then((category) =>
      category ? optionsPromise ?? listActiveResidents({}) : null,
    ),
    trackingCategoryPromise.then((category) =>
      category
        ? listTrackingTransactions({ year: trackingYear, categoryId: category.id })
        : null,
    ),
  ]);

  const baseState = {
    page,
    tab,
    dari,
    sampai,
    kategori,
    cari,
    tahun: tab === "kas" ? String(trackingYear) : undefined,
  };
  const closeHref = keuanganHref(baseState);
  const orgName = orgNameResult.ok ? orgNameResult.data : "RT";
  const headerTitle = `Keuangan ${orgName}`;
  const headerDescription = `Kelola iuran, pemasukan, pengeluaran, dan laporan kas ${groupName}.`;
  let tracking: CashTrackingData | null = null;
  let trackingError: string | null = null;
  if (trackingCategory) {
    if (trackingResidentsResult && !trackingResidentsResult.ok) {
      trackingError = resultMessage(trackingResidentsResult);
    } else if (
      trackingTransactionsResult &&
      !trackingTransactionsResult.ok
    ) {
      trackingError = resultMessage(trackingTransactionsResult);
    } else if (
      trackingResidentsResult?.ok &&
      trackingTransactionsResult?.ok
    ) {
      tracking = buildCashTracking({
        year: trackingYear,
        today,
        residents: trackingResidentsResult.data,
        transactions: trackingTransactionsResult.data,
        startMonth: trackingCategory.metadata.duesStartMonth,
      });
    }
  }

  if (!summaryResult.ok) {
    return (
      <div className="space-y-5">
        <PageHeader title={headerTitle} description={headerDescription} />
        <p
          role="alert"
          className="rounded-md bg-danger-bg p-4 text-sm text-danger"
        >
          {resultMessage(summaryResult)}
        </p>
      </div>
    );
  }

  if (!categoriesResult.ok) {
    return (
      <div className="space-y-5">
        <PageHeader title={headerTitle} description={headerDescription} />
        <p
          role="alert"
          className="rounded-md bg-danger-bg p-4 text-sm text-danger"
        >
          {resultMessage(categoriesResult)}
        </p>
      </div>
    );
  }

  const summary = summaryResult.data;
  const categories = categoriesResult.data;
  const detail =
    detailResult && detailResult.ok ? detailResult.data : null;
  const residents = residentsResult?.ok ? residentsResult.data : [];
  const prefillResidentId =
    transactionMode === "create" && warga
      ? (residents.find((resident) => resident.id === warga)?.id ?? undefined)
      : undefined;
  const prefillTransaction =
    transactionMode === "create"
      ? {
          categoryId: trackingCategory?.archivedAt == null ? trackingCategory?.id : undefined,
          residentId: prefillResidentId,
          transactionDate: tanggal || undefined,
          periodMonth: periode || undefined,
          amount: nominal,
        }
      : undefined;
  const selectedCategory =
    categoryMode && categoryMode !== "create"
      ? (categories.find((category) => category.id === id) ?? null)
      : null;
  const defaultTransactionType =
    requestedType || listType || "kas_rutin";
  const defaultCategoryType = requestedType || "kas_rutin";

  return (
    <PaymentProvider creating={transactionMode === "create"}>
      {typeof params.aksi === "string" ? <UrlModalReady /> : null}
      <CashBook
        tab={tab}
        orgName={orgName}
        groupName={groupName}
        summary={summary}
        categories={categories}
        page={page}
        hasNext={!!listResult?.ok && listResult.data.hasNext}
        transactions={listResult?.ok ? listResult.data.rows : null}
        listError={listResult && !listResult.ok ? resultMessage(listResult) : null}
        report={reportResult?.ok ? reportResult.data : null}
        reportError={
          reportResult && !reportResult.ok ? resultMessage(reportResult) : null
        }
        filters={{ dari, sampai, kategori, cari }}
        reportRange={reportRange}
        canAdd={canAdd}
        canEdit={canEdit}
        canArchive={canArchive}
        canExport={canExport}
        today={today}
        tracking={tracking ? compactTracking(tracking) : null}
        trackingCategory={trackingCategory}
        trackingError={trackingError}
        trackingYear={trackingYear}
      />

      {transactionMode === "create" && (
        <TransactionDialog
          key="create"
          trackingCategoryId={trackingCategory?.id}
          trackingYear={trackingYear}
          initialMode="create"
          transaction={null}
          categories={categories}
          residents={residents}
          residentError={residentsResult && !residentsResult.ok ? resultMessage(residentsResult) : undefined}
          groupName={groupName}
          closeHref={closeHref}
          defaultType={defaultTransactionType}
          today={today}
          prefill={prefillTransaction}
          canCreate={canAdd}
          canCancel={canArchive}
        />
      )}

      {transactionMode && transactionMode !== "create" && detail && (
        <TransactionDialog
          key={`${transactionMode}-${detail.id}`}
          initialMode={transactionMode}
          transaction={detail}
          categories={categories}
          residents={residents}
          groupName={groupName}
          closeHref={closeHref}
          defaultType={detail.type}
          today={today}
          canCreate={canAdd}
          canCancel={canArchive}
        />
      )}

      {transactionMode && transactionMode !== "create" && !detail && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-danger">
            {detailResult && !detailResult.ok
              ? resultMessage(detailResult)
              : "Data transaksi tidak ditemukan."}
          </p>
          <Link href={closeHref} className={buttonClasses("secondary")}>
            Tutup pesan
          </Link>
        </div>
      )}

      {categoryMode === "create" && (
        <CategoryDialog
          key="category-create"
          initialMode="create"
          category={null}
          defaultType={defaultCategoryType}
          groupName={groupName}
          closeHref={closeHref}
          canCreate={canAdd}
          canEdit={canEdit}
          canArchive={canArchive}
        />
      )}

      {categoryMode && categoryMode !== "create" && selectedCategory && (
        <CategoryDialog
          key={`${categoryMode}-${selectedCategory.id}`}
          initialMode={categoryMode}
          category={selectedCategory}
          defaultType={selectedCategory.type}
          groupName={groupName}
          closeHref={closeHref}
          canCreate={canAdd}
          canEdit={canEdit}
          canArchive={canArchive}
        />
      )}

      {categoryMode && categoryMode !== "create" && !selectedCategory && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-danger">
            Data kategori tidak ditemukan.
          </p>
          <Link href={closeHref} className={buttonClasses("secondary")}>
            Tutup pesan
          </Link>
        </div>
      )}
    </PaymentProvider>
  );
}
