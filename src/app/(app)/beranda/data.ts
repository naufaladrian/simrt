import "server-only";

import type { ActionResult } from "@/lib/errors";
import { can, type Permissions } from "@/lib/permissions";
import * as kegiatanQueries from "@/modules/kegiatan/queries";
import type { UpcomingActivity } from "@/modules/kegiatan/queries";
import * as keuanganQueries from "@/modules/keuangan/queries";
import type {
  CashDuesSummary,
  CashTotals,
  RecentCashTransaction,
} from "@/modules/keuangan/queries";
import * as wargaQueries from "@/modules/warga/queries";

export type BerandaData = {
  warga:
    | { allowed: false }
    | { allowed: true; activeCount: ActionResult<number> };
  keuangan:
    | { allowed: false }
    | {
        allowed: true;
        summary: ActionResult<CashTotals>;
        recentTransactions: ActionResult<RecentCashTransaction[]>;
        dues: ActionResult<CashDuesSummary>;
      };
  kegiatan:
    | { allowed: false }
    | { allowed: true; upcoming: ActionResult<UpcomingActivity[]> };
};

/**
 * Mengambil hanya data modul yang boleh dilihat akun. Query modul tidak
 * dipanggil sama sekali untuk modul tanpa izin lihat.
 */
export async function loadBerandaData(
  permissions: Permissions,
): Promise<BerandaData> {
  const wargaAllowed = can(permissions, "warga", "lihat");
  const keuanganAllowed = can(permissions, "keuangan", "lihat");
  const kegiatanAllowed = can(permissions, "kegiatan", "lihat");

  const [activeCount, summary, recentTransactions, dues, upcoming] =
    await Promise.all([
      wargaAllowed ? wargaQueries.getActiveResidentCount({}) : null,
      keuanganAllowed ? keuanganQueries.getCashSummary({}) : null,
      keuanganAllowed ? keuanganQueries.listRecentCashTransactions({}) : null,
      keuanganAllowed ? keuanganQueries.getCashDuesSummary({}) : null,
      kegiatanAllowed ? kegiatanQueries.listUpcomingActivities({}) : null,
    ]);

  return {
    warga:
      wargaAllowed && activeCount
        ? { allowed: true, activeCount }
        : { allowed: false },
    keuangan:
      keuanganAllowed && summary && recentTransactions && dues
        ? { allowed: true, summary, recentTransactions, dues }
        : { allowed: false },
    kegiatan:
      kegiatanAllowed && upcoming
        ? { allowed: true, upcoming }
        : { allowed: false },
  };
}
