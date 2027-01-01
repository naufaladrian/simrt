import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { UrlModalReady } from "@/components/ui/url-modal-feedback";
import type { loadCashPage } from "../cash-page-data";
import { CashBook } from "./cash-book";
import { keuanganHref } from "./cash-links";
import { CategoryDialog } from "./category-dialog";
import { PaymentProvider } from "./payment-provider";
import { TransactionDialog } from "./transaction-dialog";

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

export function CashPageView({
  data,
}: {
  data: Awaited<ReturnType<typeof loadCashPage>>;
}) {
  const { groupName } = data;
  if (!data.allowed) {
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

  const {
    today,
    query,
    modes: { transactionMode, categoryMode },
    access: { canAdd, canEdit, canArchive, canExport },
    orgNameResult,
    summaryResult,
    categoriesResult,
    listResult,
    reportResult,
    residentsResult,
    detailResult,
    trackingCategory,
    trackingResult,
  } = data;
  const {
    tab, dari, sampai, kategori, cari, id, warga, tanggal, periode, nominal,
    requestedType, page, listType, trackingYear, reportRange, hasModalParam,
  } = query;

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
  const tracking = trackingResult?.ok ? trackingResult.data : null;
  const trackingError = trackingResult && !trackingResult.ok ? resultMessage(trackingResult) : null;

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
      {hasModalParam ? <UrlModalReady /> : null}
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
        tracking={tracking}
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
