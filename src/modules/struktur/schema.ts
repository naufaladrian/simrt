import { sql } from "drizzle-orm";
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { groups, organizations, residents } from "../../db/schema";
import type { PublicStructureSnapshot } from "./publication";

export const periods = pgTable(
  "periods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    groupId: uuid("group_id").notNull(),
    name: text("name").notNull(),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "periods_org_id_group_id_fk",
      columns: [table.orgId, table.groupId],
      foreignColumns: [groups.orgId, groups.id],
    }).onDelete("restrict"),
    unique("periods_org_id_group_id_id_unique").on(
      table.orgId,
      table.groupId,
      table.id,
    ),
    index("periods_org_id_group_id_start_date_idx").on(
      table.orgId,
      table.groupId,
      table.startDate,
      table.id,
    ),
    check("periods_name_not_blank", sql`length(btrim(${table.name})) > 0`),
    check("periods_date_order_check", sql`${table.endDate} >= ${table.startDate}`),
  ],
);

export const positions = pgTable(
  "positions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    groupId: uuid("group_id").notNull(),
    periodId: uuid("period_id").notNull(),
    name: text("name").notNull(),
    parentId: uuid("parent_id"),
    residentId: uuid("resident_id"),
    layer: integer("layer"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    archiveReason: text("archive_reason"),
  },
  (table) => [
    foreignKey({
      name: "positions_org_id_group_id_fk",
      columns: [table.orgId, table.groupId],
      foreignColumns: [groups.orgId, groups.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "positions_org_id_group_id_period_id_fk",
      columns: [table.orgId, table.groupId, table.periodId],
      foreignColumns: [periods.orgId, periods.groupId, periods.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "positions_org_id_group_id_resident_id_fk",
      columns: [table.orgId, table.groupId, table.residentId],
      foreignColumns: [residents.orgId, residents.groupId, residents.id],
    }).onDelete("restrict"),
    unique("positions_org_id_group_id_period_id_id_unique").on(
      table.orgId,
      table.groupId,
      table.periodId,
      table.id,
    ),
    foreignKey({
      name: "positions_org_id_group_id_period_id_parent_id_fk",
      columns: [table.orgId, table.groupId, table.periodId, table.parentId],
      foreignColumns: [table.orgId, table.groupId, table.periodId, table.id],
    }).onDelete("restrict"),
    index("positions_org_id_group_id_period_id_idx").on(
      table.orgId,
      table.groupId,
      table.periodId,
      table.id,
    ),
    index("positions_org_id_group_id_resident_id_idx").on(
      table.orgId,
      table.groupId,
      table.residentId,
    ),
    check("positions_name_not_blank", sql`length(btrim(${table.name})) > 0`),
    check(
      "positions_parent_not_self",
      sql`${table.parentId} is null or ${table.parentId} <> ${table.id}`,
    ),
    check(
      "positions_layer_min_check",
      sql`${table.layer} is null or ${table.layer} >= 1`,
    ),
    check(
      "positions_layer_manual_parent_check",
      sql`${table.layer} is null or (${table.layer} = 1 and ${table.parentId} is null) or (${table.layer} > 1 and ${table.parentId} is not null)`,
    ),
    check(
      "positions_archive_check",
      sql`((${table.archivedAt} is null and ${table.archiveReason} is null) or (${table.archivedAt} is not null and ${table.archiveReason} is not null and length(btrim(${table.archiveReason})) > 0))`,
    ),
  ],
);

export const structurePublications = pgTable(
  "structure_publications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    groupId: uuid("group_id").notNull(),
    periodId: uuid("period_id").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    snapshot: jsonb("snapshot").$type<PublicStructureSnapshot>().notNull(),
  },
  (table) => [
    foreignKey({
      name: "structure_publications_org_id_group_id_fk",
      columns: [table.orgId, table.groupId],
      foreignColumns: [groups.orgId, groups.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "structure_publications_period_fk",
      columns: [table.orgId, table.groupId, table.periodId],
      foreignColumns: [periods.orgId, periods.groupId, periods.id],
    }).onDelete("restrict"),
    unique("structure_publications_org_id_group_id_unique").on(
      table.orgId,
      table.groupId,
    ),
    index("structure_publications_org_id_idx").on(table.orgId),
    check(
      "structure_publications_snapshot_object_check",
      sql`jsonb_typeof(${table.snapshot}) = 'object'`,
    ),
  ],
);
