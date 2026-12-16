import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { groups, organizations } from "../../db/schema";

export const residents = pgTable(
  "residents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    groupId: uuid("group_id").notNull(),
    name: text("name").notNull(),
    age: integer("age").notNull(),
    address: text("address"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    archiveReason: text("archive_reason"),
  },
  (table) => [
    foreignKey({
      name: "residents_org_id_group_id_fk",
      columns: [table.orgId, table.groupId],
      foreignColumns: [groups.orgId, groups.id],
    }).onDelete("restrict"),
    unique("residents_org_id_group_id_id_unique").on(table.orgId, table.groupId, table.id),
    check("residents_age_nonnegative", sql`${table.age} >= 0`),
    index("residents_active_list_idx")
      .on(table.orgId, table.groupId, table.name, table.id)
      .where(sql`${table.archivedAt} is null`),
    index("residents_archived_list_idx")
      .on(table.orgId, table.groupId, table.name, table.id)
      .where(sql`${table.archivedAt} is not null`),
  ],
);
