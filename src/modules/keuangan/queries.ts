import "server-only";

import {
  asc,
  desc,
  eq,
  gte,
  isNull,
  lt,
  lte,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb, type Database, type DbTransaction } from "@/db";
import { cashCategories, cashTransactions, groups, organizations, residents, users } from "@/db/schema";
import { secureAction } from "@/lib/action";
import { groupScoped, scoped } from "@/lib/scope";
import type { CashExportTransaction } from "./export";
import type { CashCategoryMetadata, CashTransactionType } from "./schema";
import { buildCashTracking } from "./tracking";
import {
  emptyInputSchema,
  reportSchema,
  trackingTransactionListSchema,
  transactionIdSchema,
  transactionListSchema,
} from "./validators";

export type QueryExecutor = Database | DbTransaction;

const creator = alias(users, "cash_creator");
const canceller = alias(users, "cash_canceller");

const transactionFields = {
  id: cashTransactions.id,
  type: cashTransactions.type,
  categoryId: cashTransactions.categoryId,
  categoryName: cashCategories.name,
  categoryArchivedAt: cashCategories.archivedAt,
  residentId: cashTransactions.residentId,
  residentName: residents.name,
  amount: cashTransactions.amount,
  transactionDate: cashTransactions.transactionDate,
  periodMonth: cashTransactions.periodMonth,
  description: cashTransactions.description,
  createdBy: cashTransactions.createdBy,
  createdByName: creator.name,
  createdAt: cashTransactions.createdAt,
  cancelledAt: cashTransactions.cancelledAt,
  cancelledBy: cashTransactions.cancelledBy,
  cancelledByName: canceller.name,
  cancelReason: cashTransactions.cancelReason,
};

const categoryFields = {
  id: cashCategories.id,
  type: cashCategories.type,
  name: cashCategories.name,
  metadata: cashCategories.metadata,
  archivedAt: cashCategories.archivedAt,
  archiveReason: cashCategories.archiveReason,
  createdAt: cashCategories.createdAt,
};

const residentFields = {
  id: residents.id,
  name: residents.name,
  address: residents.address,
};

export type CashTransaction = {
  id: string;
  type: CashTransactionType;
  categoryId: string;
  categoryName: string;
  categoryArchivedAt: Date | null;
  residentId: string | null;
  residentName: string | null;
  amount: number;
  transactionDate: string;
  periodMonth: string | null;
  description: string;
  createdBy: string;
  createdByName: string;
  createdAt: Date;
  cancelledAt: Date | null;
  cancelledBy: string | null;
  cancelledByName: string | null;
  cancelReason: string | null;
};

export type CashCategory = {
  id: string;
  type: CashTransactionType;
  name: string;
  metadata: CashCategoryMetadata;
  archivedAt: Date | null;
  archiveReason: string | null;
  createdAt: Date;
};

export type ResidentOption = {
  id: string;
  name: string;
  address: string | null;
};

export type CashTotals = {
  totalKasRutin: number;
  totalIncome: number;
  totalExpense: number;
  totalIn: number;
  totalOut: number;
  balance: number;
  transactionCount: number;
};

export type CashReport = {
  startDate: string;
  endDate: string;
  openingBalance: number;
  totalKasRutin: number;
  totalIncome: number;
  totalExpense: number;
  totalIn: number;
  totalOut: number;
  closingBalance: number;
  transactionCount: number;
  byCategory: {
    categoryId: string;
    categoryName: string;
    type: CashTransactionType;
    total: number;
  }[];
  monthly: {
    month: string;
    totalIn: number;
    totalOut: number;
  }[];
};

export type PublicMonthlyCash = {
  month: string;
  totalIn: number;
  totalOut: number;
};

export type PublicGroupCash = {
  groupName: string;
  balance: number;
  totalIncome: number;
  totalExpense: number;
  transactionCount: number;
  monthly: PublicMonthlyCash[];
};

export type PublicOrganizationIdentity = {
  name: string;
  rt: string;
  rw: string;
  kelurahanDesa: string | null;
  kecamatan: string | null;
  kotaKabupaten: string | null;
};

export type PublicCashPortal =
  | { status: "empty" }
  | { status: "ambiguous" }
  | {
      status: "ready";
      organization: PublicOrganizationIdentity;
      groups: PublicGroupCash[];
    };

function getTodayInJakarta(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
}

/** Daftar bulan `YYYY-MM`, terbaru lebih dulu, termasuk bulan berjalan. */
export function getLastTwelveMonths(today: string): string[] {
  const [year, month] = today.split("-").map(Number);

  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 - index, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

async function calculateTotals(
  db: QueryExecutor,
  scope: ReturnType<typeof groupScoped>,
  ...conditions: SQL[]
): Promise<CashTotals> {
  const [row] = await db
    .select({
      totalKasRutin: sql<number>`coalesce(sum(case when ${cashTransactions.type} = 'kas_rutin' then ${cashTransactions.amount} else 0 end), 0)`.mapWith(
        Number,
      ),
      totalIncome: sql<number>`coalesce(sum(case when ${cashTransactions.type} = 'income' then ${cashTransactions.amount} else 0 end), 0)`.mapWith(
        Number,
      ),
      totalExpense: sql<number>`coalesce(sum(case when ${cashTransactions.type} = 'expense' then ${cashTransactions.amount} else 0 end), 0)`.mapWith(
        Number,
      ),
      transactionCount: sql<number>`count(*)`.mapWith(Number),
    })
    .from(cashTransactions)
    .where(
      scope.where(
        cashTransactions,
        isNull(cashTransactions.cancelledAt),
        ...conditions,
      ),
    );

  const totalKasRutin = row?.totalKasRutin ?? 0;
  const totalIncome = row?.totalIncome ?? 0;
  const totalExpense = row?.totalExpense ?? 0;
  const totalIn = totalKasRutin + totalIncome;

  return {
    totalKasRutin,
    totalIncome,
    totalExpense,
    totalIn,
    totalOut: totalExpense,
    balance: totalIn - totalExpense,
    transactionCount: row?.transactionCount ?? 0,
  };
}

const list = secureAction({
  kind: "read",
  module: "keuangan",
  action: "lihat",
  schema: transactionListSchema,
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const conditions: SQL[] = [eq(cashTransactions.type, input.type)];

    if (input.startDate) {
      conditions.push(gte(cashTransactions.transactionDate, input.startDate));
    }
    if (input.endDate) {
      conditions.push(lte(cashTransactions.transactionDate, input.endDate));
    }
    if (input.categoryId) {
      conditions.push(eq(cashTransactions.categoryId, input.categoryId));
    }
    if (input.search) {
      const escaped = input.search.replace(/[\\%_]/g, "\\$&");
      const pattern = `%${escaped}%`;
      conditions.push(
        sql`(${cashTransactions.description} ilike ${pattern} or ${residents.name} ilike ${pattern} or ${cashCategories.name} ilike ${pattern})`,
      );
    }

    return db
      .select(transactionFields)
      .from(cashTransactions)
      .innerJoin(
        cashCategories,
        eq(cashCategories.id, cashTransactions.categoryId),
      )
      .leftJoin(residents, eq(residents.id, cashTransactions.residentId))
      .innerJoin(creator, eq(creator.id, cashTransactions.createdBy))
      .leftJoin(canceller, eq(canceller.id, cashTransactions.cancelledBy))
      .where(scope.where(cashTransactions, ...conditions))
      .orderBy(
        desc(cashTransactions.transactionDate),
        desc(cashTransactions.createdAt),
        desc(cashTransactions.id),
      );
  },
});

const get = secureAction({
  kind: "read",
  module: "keuangan",
  action: "lihat",
  schema: transactionIdSchema,
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const [row] = await db
      .select(transactionFields)
      .from(cashTransactions)
      .innerJoin(
        cashCategories,
        eq(cashCategories.id, cashTransactions.categoryId),
      )
      .leftJoin(residents, eq(residents.id, cashTransactions.residentId))
      .innerJoin(creator, eq(creator.id, cashTransactions.createdBy))
      .leftJoin(canceller, eq(canceller.id, cashTransactions.cancelledBy))
      .where(scope.where(cashTransactions, eq(cashTransactions.id, input.id)));

    return row ?? null;
  },
});

const listCategoriesAction = secureAction({
  kind: "read",
  module: "keuangan",
  action: "lihat",
  schema: emptyInputSchema,
  async handler({ db, orgId, groupId }) {
    const scope = groupScoped(orgId, groupId);
    return db
      .select(categoryFields)
      .from(cashCategories)
      .where(scope.where(cashCategories))
      .orderBy(
        asc(cashCategories.type),
        sql`${cashCategories.archivedAt} is not null`,
        asc(cashCategories.name),
        asc(cashCategories.id),
      );
  },
});

const listResidentOptionsAction = secureAction({
  kind: "read",
  module: "keuangan",
  action: "tambah",
  schema: emptyInputSchema,
  async handler({ db, orgId, groupId }) {
    const scope = groupScoped(orgId, groupId);
    return db
      .select(residentFields)
      .from(residents)
      .where(scope.where(residents, isNull(residents.archivedAt)))
      .orderBy(asc(residents.name), asc(residents.id));
  },
});

// Daftar warga aktif untuk tabel tracking iuran (cukup izin lihat,
// tanpa membuka picker pencatatan transaksi yang butuh izin tambah).
const listActiveResidentsAction = secureAction({
  kind: "read",
  module: "keuangan",
  action: "lihat",
  schema: emptyInputSchema,
  async handler({ db, orgId, groupId }) {
    const scope = groupScoped(orgId, groupId);
    return db
      .select(residentFields)
      .from(residents)
      .where(scope.where(residents, isNull(residents.archivedAt)))
      .orderBy(asc(residents.name), asc(residents.id));
  },
});

// Setoran untuk tracker diambil berdasarkan bulan iuran, bukan tanggal bayar,
// sehingga pembayaran terlambat tetap masuk ke bulan yang dibayar.
const listTrackingTransactionsAction = secureAction({
  kind: "read",
  module: "keuangan",
  action: "lihat",
  schema: trackingTransactionListSchema,
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    return db
      .select({
        residentId: cashTransactions.residentId,
        categoryId: cashTransactions.categoryId,
        amount: cashTransactions.amount,
        transactionDate: cashTransactions.transactionDate,
        periodMonth: cashTransactions.periodMonth,
        cancelledAt: cashTransactions.cancelledAt,
      })
      .from(cashTransactions)
      .where(
        scope.where(
          cashTransactions,
          eq(cashTransactions.type, "kas_rutin"),
          eq(cashTransactions.categoryId, input.categoryId),
          isNull(cashTransactions.cancelledAt),
          gte(cashTransactions.periodMonth, `${input.year}-01-01`),
          lte(cashTransactions.periodMonth, `${input.year}-12-31`),
        ),
      )
      .orderBy(
        asc(cashTransactions.periodMonth),
        asc(cashTransactions.transactionDate),
        asc(cashTransactions.id),
      );
  },
});

export type RecentCashTransaction = {
  id: string;
  type: CashTransactionType;
  transactionDate: string;
  description: string;
  amount: number;
};

const listRecentTransactionsAction = secureAction({
  kind: "read",
  module: "keuangan",
  action: "lihat",
  schema: emptyInputSchema,
  async handler({ db, orgId, groupId }) {
    const scope = groupScoped(orgId, groupId);
    return db
      .select({
        id: cashTransactions.id,
        type: cashTransactions.type,
        transactionDate: cashTransactions.transactionDate,
        description: cashTransactions.description,
        amount: cashTransactions.amount,
      })
      .from(cashTransactions)
      .where(scope.where(cashTransactions, isNull(cashTransactions.cancelledAt)))
      .orderBy(
        desc(cashTransactions.transactionDate),
        desc(cashTransactions.createdAt),
        desc(cashTransactions.id),
      )
      .limit(5);
  },
});

export type CashDuesSummary = {
  year: number;
  residentCount: number;
  arrearsCount: number;
  arrearsAmount: number;
  startMonth: string | null;
};

const getDuesSummaryAction = secureAction({
  kind: "read",
  module: "keuangan",
  action: "lihat",
  schema: emptyInputSchema,
  async handler({ db, orgId, groupId }) {
    const scope = groupScoped(orgId, groupId);
    const today = getTodayInJakarta();
    const year = Number(today.slice(0, 4));

    const [category] = await db
      .select({
        id: cashCategories.id,
        metadata: cashCategories.metadata,
      })
      .from(cashCategories)
      .where(scope.where(cashCategories, eq(cashCategories.type, "kas_rutin")))
      .orderBy(
        sql`${cashCategories.archivedAt} is not null`,
        asc(cashCategories.name),
        asc(cashCategories.id),
      )
      .limit(1);

    if (!category) {
      return {
        year,
        residentCount: 0,
        arrearsCount: 0,
        arrearsAmount: 0,
        startMonth: null,
      };
    }

    const [residentRows, transactionRows] = await Promise.all([
      db
        .select({
          id: residents.id,
          name: residents.name,
          address: residents.address,
        })
        .from(residents)
        .where(scope.where(residents, isNull(residents.archivedAt)))
        .orderBy(asc(residents.name), asc(residents.id)),
      db
        .select({
          residentId: cashTransactions.residentId,
          categoryId: cashTransactions.categoryId,
          amount: cashTransactions.amount,
          transactionDate: cashTransactions.transactionDate,
          periodMonth: cashTransactions.periodMonth,
          cancelledAt: cashTransactions.cancelledAt,
        })
        .from(cashTransactions)
        .where(
          scope.where(
            cashTransactions,
            eq(cashTransactions.type, "kas_rutin"),
            eq(cashTransactions.categoryId, category.id),
            isNull(cashTransactions.cancelledAt),
            gte(cashTransactions.periodMonth, `${year}-01-01`),
            lte(cashTransactions.periodMonth, `${year}-12-31`),
          ),
        )
        .orderBy(
          asc(cashTransactions.periodMonth),
          asc(cashTransactions.transactionDate),
          asc(cashTransactions.id),
        ),
    ]);

    const tracking = buildCashTracking({
      year,
      today,
      residents: residentRows,
      transactions: transactionRows,
      startMonth: category.metadata.duesStartMonth,
    });

    return {
      year,
      residentCount: tracking.rows.length,
      arrearsCount: tracking.arrearsCount,
      arrearsAmount: tracking.rows.reduce(
        (total, row) => total + row.arrears * tracking.nominal,
        0,
      ),
      startMonth: tracking.startMonth,
    };
  },
});

const getOrganizationNameAction = secureAction({
  kind: "read",
  module: "keuangan",
  action: "lihat",
  schema: emptyInputSchema,
  async handler({ db, orgId }) {
    const [row] = await db
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .limit(1);
    return row?.name ?? "";
  },
});

const getSummaryAction = secureAction({
  kind: "read",
  module: "keuangan",
  action: "lihat",
  schema: emptyInputSchema,
  async handler({ db, orgId, groupId }) {
    return calculateTotals(db, groupScoped(orgId, groupId));
  },
});

/**
 * Data halaman publik: hanya identitas RT dan agregat kas kedua kelompok.
 * Tidak mengambil warga, deskripsi, bukti, atau alasan batal.
 */
export async function getPublicCashPortal(): Promise<PublicCashPortal> {
  const db = getDb();

  return db.transaction(
    async (tx) => {
      const orgRows = await tx
        .select({
          id: organizations.id,
          name: organizations.name,
          rt: organizations.rt,
          rw: organizations.rw,
          kelurahanDesa: organizations.kelurahanDesa,
          kecamatan: organizations.kecamatan,
          kotaKabupaten: organizations.kotaKabupaten,
        })
        .from(organizations)
        .limit(2);

      if (orgRows.length === 0) {
        return { status: "empty" as const };
      }

      if (orgRows.length > 1) {
        return { status: "ambiguous" as const };
      }

      const organization = orgRows[0];
      const groupRows = await tx
        .select({
          id: groups.id,
          name: groups.name,
        })
        .from(groups)
        .where(scoped(organization.id).where(groups))
        .orderBy(asc(groups.type), asc(groups.name), asc(groups.id));

      const today = getTodayInJakarta();
      const months = getLastTwelveMonths(today);
      const startDate = `${months[months.length - 1]}-01`;
      const [year, month] = today.split("-").map(Number);
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      const endDate = `${today.slice(0, 7)}-${String(lastDay).padStart(2, "0")}`;

      const publicGroups: PublicGroupCash[] = [];

      for (const group of groupRows) {
        const scope = groupScoped(organization.id, group.id);
        const totals = await calculateTotals(tx, scope);
        const monthExpression = sql<string>`to_char(${cashTransactions.transactionDate}, 'YYYY-MM')`;
        const monthRows = await tx
          .select({
            month: monthExpression,
            totalIn: sql<number>`coalesce(sum(case when ${cashTransactions.type} in ('kas_rutin', 'income') then ${cashTransactions.amount} else 0 end), 0)`.mapWith(
              Number,
            ),
            totalOut: sql<number>`coalesce(sum(case when ${cashTransactions.type} = 'expense' then ${cashTransactions.amount} else 0 end), 0)`.mapWith(
              Number,
            ),
          })
          .from(cashTransactions)
          .where(
            scope.where(
              cashTransactions,
              isNull(cashTransactions.cancelledAt),
              gte(cashTransactions.transactionDate, startDate),
              lte(cashTransactions.transactionDate, endDate),
            ),
          )
          .groupBy(monthExpression)
          .orderBy(asc(monthExpression));

        const byMonth = new Map(monthRows.map((row) => [row.month, row]));

        publicGroups.push({
          groupName: group.name,
          balance: totals.balance,
          totalIncome: totals.totalIn,
          totalExpense: totals.totalExpense,
          transactionCount: totals.transactionCount,
          monthly: months.map((monthKey) => {
            const row = byMonth.get(monthKey);
            return {
              month: monthKey,
              totalIn: row?.totalIn ?? 0,
              totalOut: row?.totalOut ?? 0,
            };
          }),
        });
      }

      return {
        status: "ready" as const,
        organization: {
          name: organization.name,
          rt: organization.rt,
          rw: organization.rw,
          kelurahanDesa: organization.kelurahanDesa,
          kecamatan: organization.kecamatan,
          kotaKabupaten: organization.kotaKabupaten,
        },
        groups: publicGroups,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function buildCashReport(
  db: QueryExecutor,
  scope: ReturnType<typeof groupScoped>,
  input: { startDate: string; endDate: string },
): Promise<CashReport> {
  // Seluruh bagian laporan harus membaca snapshot yang sama ketika kas berubah.
  return db.transaction(
    (tx) => readCashReport(tx, scope, input),
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

async function readCashReport(
  db: DbTransaction,
  scope: ReturnType<typeof groupScoped>,
  input: { startDate: string; endDate: string },
): Promise<CashReport> {
  const periodConditions = [
    gte(cashTransactions.transactionDate, input.startDate),
    lte(cashTransactions.transactionDate, input.endDate),
  ];
  const activePeriod = scope.where(
    cashTransactions,
    isNull(cashTransactions.cancelledAt),
    ...periodConditions,
  );
  const opening = await calculateTotals(
    db,
    scope,
    lt(cashTransactions.transactionDate, input.startDate),
  );
  const period = await calculateTotals(db, scope, ...periodConditions);

  const monthExpression = sql<string>`to_char(${cashTransactions.transactionDate}, 'YYYY-MM')`;
  const byCategory = await db
    .select({
      categoryId: cashTransactions.categoryId,
      categoryName: cashCategories.name,
      type: cashTransactions.type,
      total: sql<number>`sum(${cashTransactions.amount})`.mapWith(Number),
    })
    .from(cashTransactions)
    .innerJoin(
      cashCategories,
      eq(cashCategories.id, cashTransactions.categoryId),
    )
    .where(activePeriod)
    .groupBy(
      cashTransactions.categoryId,
      cashCategories.name,
      cashTransactions.type,
    )
    .orderBy(
      asc(cashTransactions.type),
      sql`sum(${cashTransactions.amount}) desc`,
      asc(cashCategories.name),
    );
  const monthly = await db
    .select({
      month: monthExpression,
      totalIn: sql<number>`coalesce(sum(case when ${cashTransactions.type} in ('kas_rutin', 'income') then ${cashTransactions.amount} else 0 end), 0)`.mapWith(
        Number,
      ),
      totalOut: sql<number>`coalesce(sum(case when ${cashTransactions.type} = 'expense' then ${cashTransactions.amount} else 0 end), 0)`.mapWith(
        Number,
      ),
    })
    .from(cashTransactions)
    .where(activePeriod)
    .groupBy(monthExpression)
    .orderBy(asc(monthExpression));

  return {
    startDate: input.startDate,
    endDate: input.endDate,
    openingBalance: opening.balance,
    totalKasRutin: period.totalKasRutin,
    totalIncome: period.totalIncome,
    totalExpense: period.totalExpense,
    totalIn: period.totalIn,
    totalOut: period.totalOut,
    closingBalance: opening.balance + period.balance,
    transactionCount: period.transactionCount,
    byCategory,
    monthly,
  };
}

const getReportAction = secureAction({
  kind: "read",
  module: "keuangan",
  action: "lihat",
  schema: reportSchema,
  async handler({ db, orgId, groupId, input }) {
    return buildCashReport(db, groupScoped(orgId, groupId), input);
  },
});

/**
 * Rincian transaksi aktif untuk ekspor laporan. Rentang tanggal transaksi
 * inklusif pada kedua batas; urutan tanggal naik dengan tie-breaker tetap.
 */
export async function listCashExportTransactions(
  db: QueryExecutor,
  scope: ReturnType<typeof groupScoped>,
  input: { startDate: string; endDate: string },
): Promise<CashExportTransaction[]> {
  const rows = await db
    .select({
      transactionDate: cashTransactions.transactionDate,
      type: cashTransactions.type,
      categoryName: cashCategories.name,
      description: cashTransactions.description,
      residentName: residents.name,
      periodMonth: cashTransactions.periodMonth,
      amount: cashTransactions.amount,
    })
    .from(cashTransactions)
    .innerJoin(
      cashCategories,
      eq(cashCategories.id, cashTransactions.categoryId),
    )
    .leftJoin(residents, eq(residents.id, cashTransactions.residentId))
    .where(
      scope.where(
        cashTransactions,
        isNull(cashTransactions.cancelledAt),
        gte(cashTransactions.transactionDate, input.startDate),
        lte(cashTransactions.transactionDate, input.endDate),
      ),
    )
    .orderBy(
      asc(cashTransactions.transactionDate),
      asc(cashTransactions.createdAt),
      asc(cashTransactions.id),
    );

  return rows;
}

export async function listTransactions(input: unknown) {
  "use server";
  return list(input);
}

export async function getTransaction(input: unknown) {
  "use server";
  return get(input);
}

export async function listCashCategories(input: unknown) {
  "use server";
  return listCategoriesAction(input);
}

export async function listResidentOptions(input: unknown) {
  "use server";
  return listResidentOptionsAction(input);
}

export async function listActiveResidents(input: unknown) {
  "use server";
  return listActiveResidentsAction(input);
}

export async function listTrackingTransactions(input: unknown) {
  "use server";
  return listTrackingTransactionsAction(input);
}

export async function listRecentCashTransactions(input: unknown) {
  "use server";
  return listRecentTransactionsAction(input);
}

export async function getCashDuesSummary(input: unknown) {
  "use server";
  return getDuesSummaryAction(input);
}

export async function getCashOrganizationName(input: unknown) {
  "use server";
  return getOrganizationNameAction(input);
}

export async function getCashSummary(input: unknown) {
  "use server";
  return getSummaryAction(input);
}

export async function getCashReport(input: unknown) {
  "use server";
  return getReportAction(input);
}
