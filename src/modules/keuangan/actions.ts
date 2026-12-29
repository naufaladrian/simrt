"use server";

import "server-only";

import { eq, isNull, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cashCategories, cashTransactions, residents } from "@/db/schema";
import { secureAction } from "@/lib/action";
import type { ActionResult } from "@/lib/errors";
import { can, getSessionPermissions } from "@/lib/permissions";
import { groupScoped } from "@/lib/scope";
import {
  buildCashExportRows,
  buildCashReportCsv,
  buildCashReportXlsx,
  cashExportFilename,
  type CashExportFile,
  type CashExportFormat,
} from "./export";
import { getTrackingPage } from "./tracking-page";
import { listCashExportTransactions } from "./queries";
import type { CashCategoryMetadata, CashTransactionType } from "./schema";
import {
  archiveCategorySchema,
  cancelTransactionSchema,
  categoryFormSchema,
  reportSchema,
  transactionFormSchema,
  updateCategorySchema,
} from "./validators";

class DomainError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "DomainError";
    this.code = code;
  }
}

type IdRow = { id: string };

function databaseErrorValue(error: unknown, property: "code" | "constraint") {
  let current: unknown = error;

  for (let depth = 0; depth < 5; depth += 1) {
    if (typeof current !== "object" || current === null) return undefined;
    const value = (current as Record<string, unknown>)[property];
    if (typeof value === "string") return value;
    current = (current as { cause?: unknown }).cause;
  }

  return undefined;
}

function mapDomainError(error: unknown) {
  if (error instanceof DomainError) {
    return { error: error.message, code: error.code };
  }

  // Ubah jenis kategori dapat balapan dengan pencatatan transaksi baru.
  // Pelanggaran FK kategori berarti kategori sudah terpakai.
  if (
    databaseErrorValue(error, "code") === "23503" &&
    databaseErrorValue(error, "constraint") ===
      "cash_transactions_org_group_category_type_fk"
  ) {
    return {
      error: "Jenis kategori tidak dapat diubah karena sudah dipakai transaksi.",
      code: "CATEGORY_IN_USE",
    };
  }

  return null;
}

async function revalidateAfterWrite<T>(
  result: ActionResult<T>,
): Promise<ActionResult<T>> {
  if (result.ok) {
    revalidatePath("/keuangan");
    revalidatePath("/beranda");
    revalidatePath("/");
  }
  return result;
}

const createTransactionAction = secureAction({
  kind: "write",
  module: "keuangan",
  action: "tambah",
  schema: transactionFormSchema,
  mapError: mapDomainError,
  audit: {
    action: "keuangan.transaksi.tambah",
    entityType: "cash_transaction",
    entityId: (row: IdRow) => row.id,
  },
  async handler({ db, orgId, groupId, session, input }) {
    const scope = groupScoped(orgId, groupId);
    const [category] = await db
      .select({ id: cashCategories.id, name: cashCategories.name })
      .from(cashCategories)
      .where(
        scope.where(
          cashCategories,
          eq(cashCategories.id, input.categoryId),
          eq(cashCategories.type, input.type),
          isNull(cashCategories.archivedAt),
        ),
      )
      .limit(1)
      .for("share");

    if (!category) {
      throw new DomainError(
        "CATEGORY_NOT_FOUND",
        "Kategori tidak ditemukan atau sudah diarsipkan.",
      );
    }

    let residentId: string | null = null;
    let description = input.description;

    if (input.type === "kas_rutin") {
      if (!input.residentId) {
        throw new DomainError(
          "RESIDENT_NOT_FOUND",
          "Warga tidak ditemukan atau sudah diarsipkan di kelompok ini.",
        );
      }

      const [resident] = await db
        .select({ id: residents.id, name: residents.name })
        .from(residents)
        .where(
          scope.where(
            residents,
            eq(residents.id, input.residentId),
            isNull(residents.archivedAt),
          ),
        )
        .limit(1)
        .for("share");

      if (!resident) {
        throw new DomainError(
          "RESIDENT_NOT_FOUND",
          "Warga tidak ditemukan atau sudah diarsipkan di kelompok ini.",
        );
      }

      residentId = resident.id;
      description ||= `${category.name} - ${resident.name}`;
    }

    const [row] = await db
      .insert(cashTransactions)
      .values(
        scope.values(cashTransactions, {
          type: input.type,
          categoryId: input.categoryId,
          residentId,
          amount: input.amount,
          transactionDate: input.transactionDate,
          periodMonth: input.periodMonth,
          description,
          createdBy: session.user.id,
        }),
      )
      .returning({ id: cashTransactions.id });

    return row;
  },
});

const cancelTransactionAction = secureAction({
  kind: "write",
  module: "keuangan",
  action: "arsip",
  schema: cancelTransactionSchema,
  mapError: mapDomainError,
  audit: {
    action: "keuangan.transaksi.batal",
    entityType: "cash_transaction",
    entityId: (row: IdRow) => row.id,
  },
  async handler({ db, orgId, groupId, session, input }) {
    const scope = groupScoped(orgId, groupId);
    const [row] = await db
      .update(cashTransactions)
      .set({
        cancelledAt: new Date(),
        cancelledBy: session.user.id,
        cancelReason: input.reason,
      })
      .where(
        scope.where(
          cashTransactions,
          eq(cashTransactions.id, input.id),
          isNull(cashTransactions.cancelledAt),
        ),
      )
      .returning({ id: cashTransactions.id });

    if (!row) {
      throw new DomainError(
        "NOT_FOUND",
        "Transaksi tidak tersedia atau sudah dibatalkan.",
      );
    }

    return row;
  },
});

function buildCategoryMetadata(
  input: { type: CashTransactionType; duesStartMonth?: string },
  existing: CashCategoryMetadata = {},
): CashCategoryMetadata {
  const next: CashCategoryMetadata = { ...existing };
  delete next.duesStartMonth;
  if (input.type === "kas_rutin" && input.duesStartMonth) {
    next.duesStartMonth = input.duesStartMonth;
  }
  return next;
}

const createCategoryAction = secureAction({
  kind: "write",
  module: "keuangan",
  action: "tambah",
  schema: categoryFormSchema,
  mapError: mapDomainError,
  audit: {
    action: "keuangan.kategori.tambah",
    entityType: "cash_category",
    entityId: (row: IdRow) => row.id,
  },
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const [duplicate] = await db
      .select({ id: cashCategories.id })
      .from(cashCategories)
      .where(
        scope.where(
          cashCategories,
          eq(cashCategories.type, input.type),
          isNull(cashCategories.archivedAt),
          sql`lower(${cashCategories.name}) = lower(${input.name})`,
        ),
      )
      .limit(1);

    if (duplicate) {
      throw new DomainError(
        "DUPLICATE_CATEGORY",
        "Kategori dengan nama tersebut sudah ada.",
      );
    }

    const [row] = await db
      .insert(cashCategories)
      .values(
        scope.values(cashCategories, {
          type: input.type,
          name: input.name,
          metadata: buildCategoryMetadata(input),
        }),
      )
      .returning({ id: cashCategories.id });

    return row;
  },
});

const updateCategoryAction = secureAction({
  kind: "write",
  module: "keuangan",
  action: "ubah",
  schema: updateCategorySchema,
  mapError: mapDomainError,
  audit: {
    action: "keuangan.kategori.ubah",
    entityType: "cash_category",
    entityId: (row: IdRow) => row.id,
  },
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const [existing] = await db
      .select({
        id: cashCategories.id,
        type: cashCategories.type,
        metadata: cashCategories.metadata,
      })
      .from(cashCategories)
      .where(
        scope.where(
          cashCategories,
          eq(cashCategories.id, input.id),
          isNull(cashCategories.archivedAt),
        ),
      )
      .limit(1)
      .for("no key update");

    if (!existing) {
      throw new DomainError(
        "NOT_FOUND",
        "Kategori tidak ditemukan atau sudah diarsipkan.",
      );
    }

    if (existing.type !== input.type) {
      const [used] = await db
        .select({ id: cashTransactions.id })
        .from(cashTransactions)
        .where(
          scope.where(
            cashTransactions,
            eq(cashTransactions.categoryId, input.id),
          ),
        )
        .limit(1);

      if (used) {
        throw new DomainError(
          "CATEGORY_IN_USE",
          "Jenis kategori tidak dapat diubah karena sudah dipakai transaksi.",
        );
      }
    }

    const [duplicate] = await db
      .select({ id: cashCategories.id })
      .from(cashCategories)
      .where(
        scope.where(
          cashCategories,
          eq(cashCategories.type, input.type),
          isNull(cashCategories.archivedAt),
          ne(cashCategories.id, input.id),
          sql`lower(${cashCategories.name}) = lower(${input.name})`,
        ),
      )
      .limit(1);

    if (duplicate) {
      throw new DomainError(
        "DUPLICATE_CATEGORY",
        "Kategori dengan nama tersebut sudah ada.",
      );
    }

    const [row] = await db
      .update(cashCategories)
      .set({
        name: input.name,
        type: input.type,
        metadata: buildCategoryMetadata(input, existing.metadata),
      })
      .where(
        scope.where(
          cashCategories,
          eq(cashCategories.id, input.id),
          isNull(cashCategories.archivedAt),
        ),
      )
      .returning({ id: cashCategories.id });

    if (!row) {
      throw new DomainError(
        "NOT_FOUND",
        "Kategori tidak ditemukan atau sudah diarsipkan.",
      );
    }

    return row;
  },
});

const archiveCategoryAction = secureAction({
  kind: "write",
  module: "keuangan",
  action: "arsip",
  schema: archiveCategorySchema,
  mapError: mapDomainError,
  audit: {
    action: "keuangan.kategori.arsip",
    entityType: "cash_category",
    entityId: (row: IdRow) => row.id,
  },
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const [row] = await db
      .update(cashCategories)
      .set({ archivedAt: new Date(), archiveReason: input.reason })
      .where(
        scope.where(
          cashCategories,
          eq(cashCategories.id, input.id),
          isNull(cashCategories.archivedAt),
        ),
      )
      .returning({ id: cashCategories.id });

    if (!row) {
      throw new DomainError(
        "NOT_FOUND",
        "Kategori tidak ditemukan atau sudah diarsipkan.",
      );
    }

    return row;
  },
});

/**
 * Query dan pemetaan baris dipakai bersama oleh CSV dan XLSX. Izin ekspor
 * sudah diperiksa secureAction; izin lihat tetap diwajibkan agar rincian
 * transaksi tidak bocor ke peran yang hanya bisa mengekspor.
 */
async function buildCashReportExport(
  db: Parameters<typeof listCashExportTransactions>[0],
  orgId: string,
  groupId: string,
  session: Parameters<typeof getSessionPermissions>[0],
  input: { startDate: string; endDate: string },
  format: CashExportFormat,
): Promise<CashExportFile> {
  const permissions = await getSessionPermissions(session);
  if (!permissions || !can(permissions, "keuangan", "lihat")) {
    throw new DomainError(
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk tindakan ini.",
    );
  }

  const transactions = await listCashExportTransactions(
    db,
    groupScoped(orgId, groupId),
    input,
  );
  if (transactions.length === 0) {
    throw new DomainError(
      "EMPTY_PERIOD",
      "Tidak ada transaksi pada periode ini untuk diunduh.",
    );
  }

  const rows = buildCashExportRows(transactions);
  const filename = cashExportFilename(input.startDate, input.endDate, format);

  if (format === "csv") {
    const csv = buildCashReportCsv(rows);
    return {
      filename,
      mimeType: "text/csv;charset=utf-8",
      contentBase64: Buffer.from(csv, "utf8").toString("base64"),
    };
  }

  const xlsx = buildCashReportXlsx(rows);
  return {
    filename,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    contentBase64: xlsx.toString("base64"),
  };
}

function createExportReportAction(format: CashExportFormat) {
  return secureAction({
    kind: "read",
    module: "keuangan",
    action: "ekspor",
    schema: reportSchema,
    mapError: mapDomainError,
    async handler({ db, orgId, groupId, input, session }) {
      return buildCashReportExport(
        db,
        orgId,
        groupId,
        session,
        input,
        format,
      );
    },
  });
}

const exportCsvAction = createExportReportAction("csv");
const exportXlsxAction = createExportReportAction("xlsx");

export async function createCashTransaction(input: unknown) {
  return revalidateAfterWrite(await createTransactionAction(input));
}

export async function cancelCashTransaction(input: unknown) {
  return revalidateAfterWrite(await cancelTransactionAction(input));
}

export async function createCashCategory(input: unknown) {
  return revalidateAfterWrite(await createCategoryAction(input));
}

export async function updateCashCategory(input: unknown) {
  return revalidateAfterWrite(await updateCategoryAction(input));
}

export async function archiveCashCategory(input: unknown) {
  return revalidateAfterWrite(await archiveCategoryAction(input));
}

export async function exportCashReportCsv(input: unknown) {
  return exportCsvAction(input);
}

export async function exportCashReportXlsx(input: unknown) {
  return exportXlsxAction(input);
}

export async function loadTrackingPage(input: unknown) {
  return getTrackingPage(input);
}
