import "server-only";

import { can, getSessionPermissions } from "@/lib/permissions";
import { requireSession } from "@/lib/session";
import { getSessionGroupName } from "@/modules/auth/queries";
import {
  getCashDialogModes,
  parseCashPageParams,
  type CashSearchParams,
} from "./cash-page-params";
import {
  getCashOrganizationName,
  getCashReport,
  getCashSummary,
  getTransaction,
  listCashCategories,
  listResidentOptions,
  listTransactionPage,
} from "./queries";
import { getTrackingPage } from "./tracking-page";

export async function loadCashPage(params: CashSearchParams) {
  const session = await requireSession();
  const [permissions, groupName] = await Promise.all([
    getSessionPermissions(session),
    getSessionGroupName(session),
  ]);

  if (!permissions || !can(permissions, "keuangan", "lihat")) {
    return { allowed: false, groupName } as const;
  }

  const canAdd = can(permissions, "keuangan", "tambah");
  const canEdit = can(permissions, "keuangan", "ubah");
  const canArchive = can(permissions, "keuangan", "arsip");
  const canExport = can(permissions, "keuangan", "ekspor");

  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
  const query = parseCashPageParams(params, today);
  const access = { canAdd, canEdit, canArchive, canExport };
  const modes = getCashDialogModes(query, access);
  const { tab, dari, sampai, kategori, cari, id, page, listType, trackingYear, reportRange } = query;
  const { transactionMode } = modes;

  const residentsPromise =
    transactionMode === "create" ? listResidentOptions({}) : null;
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
    trackingResult,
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
    residentsPromise,
    (transactionMode === "detail" || transactionMode === "cancel") && id
      ? getTransaction({ id })
      : Promise.resolve(null),
    trackingCategoryPromise,
    trackingCategoryPromise.then((category) =>
      category
        ? getTrackingPage({ year: trackingYear, categoryId: category.id })
        : null,
    ),
  ]);

  return {
    allowed: true,
    groupName,
    today,
    query,
    access,
    modes,
    orgNameResult,
    summaryResult,
    categoriesResult,
    listResult,
    reportResult,
    residentsResult,
    detailResult,
    trackingCategory,
    trackingResult,
  } as const;
}
