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
import type { Database, DbTransaction } from "@/db";
import { cashCategories, cashTransactions, organizations, residents, users } from "@/db/schema";
import { secureAction } from "@/lib/action";
import { groupScoped } from "@/lib/scope";
import type { CashCategoryMetadata, CashTransactionType } from "./schema";
import {
  emptyInputSchema,
  reportSchema,
  trackingTransactionListSchema,
  transactionIdSchema,
  transactionListSchema,
} from "./validators";

type QueryExecutor = Database | DbTransaction;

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

export async function buildCashReport(
  db: QueryExecutor,
  scope: ReturnType<typeof groupScoped>,
  input: { startDate: string; endDate: string },
): Promise<CashReport> {
  const [opening, period] = await Promise.all([
    calculateTotals(
      db,
      scope,
      lt(cashTransactions.transactionDate, input.startDate),
    ),
    calculateTotals(
      db,
      scope,
      gte(cashTransactions.transactionDate, input.startDate),
      lte(cashTransactions.transactionDate, input.endDate),
    ),
  ]);

  const monthExpression = sql<string>`to_char(${cashTransactions.transactionDate}, 'YYYY-MM')`;
  const [byCategory, monthly] = await Promise.all([
    db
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
      .where(
        scope.where(
          cashTransactions,
          isNull(cashTransactions.cancelledAt),
          gte(cashTransactions.transactionDate, input.startDate),
          lte(cashTransactions.transactionDate, input.endDate),
        ),
      )
      .groupBy(
        cashTransactions.categoryId,
        cashCategories.name,
        cashTransactions.type,
      )
      .orderBy(
        asc(cashTransactions.type),
        sql`sum(${cashTransactions.amount}) desc`,
        asc(cashCategories.name),
      ),
    db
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
          gte(cashTransactions.transactionDate, input.startDate),
          lte(cashTransactions.transactionDate, input.endDate),
        ),
      )
      .groupBy(monthExpression)
      .orderBy(asc(monthExpression)),
  ]);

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
