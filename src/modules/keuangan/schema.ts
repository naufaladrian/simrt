import { sql } from "drizzle-orm";
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { groups, organizations, residents, users } from "../../db/schema";

export const cashTransactionType = pgEnum("cash_transaction_type", [
  "kas_rutin",
  "income",
  "expense",
]);

export type CashTransactionType =
  (typeof cashTransactionType.enumValues)[number];

/** Konfigurasi tambahan per kategori, disimpan sebagai JSON. */
export type CashCategoryMetadata = {
  /** Bulan pertama iuran kas rutin ditagih (format YYYY-MM). */
  duesStartMonth?: string;
};

export const cashCategories = pgTable(
  "cash_categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    groupId: uuid("group_id").notNull(),
    type: cashTransactionType("type").notNull(),
    name: text("name").notNull(),
    metadata: jsonb("metadata")
      .$type<CashCategoryMetadata>()
      .notNull()
      .default({}),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    archiveReason: text("archive_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "cash_categories_org_id_group_id_fk",
      columns: [table.orgId, table.groupId],
      foreignColumns: [groups.orgId, groups.id],
    }).onDelete("restrict"),
    unique("cash_categories_org_id_group_id_id_type_unique").on(
      table.orgId,
      table.groupId,
      table.id,
      table.type,
    ),
    index("cash_categories_org_id_group_id_type_idx").on(
      table.orgId,
      table.groupId,
      table.type,
    ),
    check(
      "cash_categories_name_not_blank",
      sql`length(btrim(${table.name})) > 0`,
    ),
    check(
      "cash_categories_metadata_check",
      sql`jsonb_typeof(${table.metadata}) = 'object' and (${table.metadata}->>'duesStartMonth' is null or ${table.metadata}->>'duesStartMonth' ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')`,
    ),
    check(
      "cash_categories_archive_check",
      sql`((${table.archivedAt} is null and ${table.archiveReason} is null) or (${table.archivedAt} is not null and ${table.archiveReason} is not null and length(btrim(${table.archiveReason})) > 0))`,
    ),
  ],
);

export const cashTransactions = pgTable(
  "cash_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    groupId: uuid("group_id").notNull(),
    type: cashTransactionType("type").notNull(),
    categoryId: uuid("category_id").notNull(),
    residentId: uuid("resident_id"),
    amount: integer("amount").notNull(),
    transactionDate: date("transaction_date", { mode: "string" }).notNull(),
    periodMonth: date("period_month", { mode: "string" }),
    description: text("description").notNull(),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledBy: uuid("cancelled_by"),
    cancelReason: text("cancel_reason"),
  },
  (table) => [
    foreignKey({
      name: "cash_transactions_org_id_group_id_fk",
      columns: [table.orgId, table.groupId],
      foreignColumns: [groups.orgId, groups.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "cash_transactions_org_group_category_type_fk",
      columns: [
        table.orgId,
        table.groupId,
        table.categoryId,
        table.type,
      ],
      foreignColumns: [
        cashCategories.orgId,
        cashCategories.groupId,
        cashCategories.id,
        cashCategories.type,
      ],
    }).onDelete("restrict"),
    foreignKey({
      name: "cash_transactions_org_id_group_id_resident_id_fk",
      columns: [table.orgId, table.groupId, table.residentId],
      foreignColumns: [residents.orgId, residents.groupId, residents.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "cash_transactions_org_id_created_by_fk",
      columns: [table.orgId, table.createdBy],
      foreignColumns: [users.orgId, users.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "cash_transactions_org_id_cancelled_by_fk",
      columns: [table.orgId, table.cancelledBy],
      foreignColumns: [users.orgId, users.id],
    }).onDelete("restrict"),
    index("cash_transactions_org_id_group_id_transaction_date_idx").on(
      table.orgId,
      table.groupId,
      table.transactionDate,
      table.createdAt,
      table.id,
    ),
    index("cash_transactions_active_group_date_idx")
      .on(table.orgId, table.groupId, table.transactionDate)
      .where(sql`${table.cancelledAt} is null`),
    index("cash_transactions_org_id_group_id_category_id_idx").on(
      table.orgId,
      table.groupId,
      table.categoryId,
    ),
    check(
      "cash_transactions_amount_positive",
      sql`${table.amount} > 0`,
    ),
    check(
      "cash_transactions_description_not_blank",
      sql`length(btrim(${table.description})) > 0`,
    ),
    check(
      "cash_transactions_resident_type_check",
      sql`((${table.type} = 'kas_rutin' and ${table.residentId} is not null) or (${table.type} in ('income', 'expense') and ${table.residentId} is null))`,
    ),
    check(
      "cash_transactions_period_month_check",
      sql`((${table.type} = 'kas_rutin' and ${table.periodMonth} is not null and ${table.periodMonth} = date_trunc('month', ${table.periodMonth})::date) or (${table.type} in ('income', 'expense') and ${table.periodMonth} is null))`,
    ),
    check(
      "cash_transactions_cancellation_check",
      sql`((${table.cancelledAt} is null and ${table.cancelledBy} is null and ${table.cancelReason} is null) or (${table.cancelledAt} is not null and ${table.cancelledBy} is not null and ${table.cancelReason} is not null and length(btrim(${table.cancelReason})) > 0))`,
    ),
  ],
);
