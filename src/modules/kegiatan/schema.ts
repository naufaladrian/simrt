import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { groups, organizations, users } from "../../db/schema";

export const activities = pgTable(
  "activities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    groupId: uuid("group_id").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    location: text("location").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdBy: uuid("created_by").notNull(),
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
      name: "activities_org_id_group_id_fk",
      columns: [table.orgId, table.groupId],
      foreignColumns: [groups.orgId, groups.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "activities_org_id_created_by_fk",
      columns: [table.orgId, table.createdBy],
      foreignColumns: [users.orgId, users.id],
    }).onDelete("restrict"),
    unique("activities_org_id_group_id_id_unique").on(
      table.orgId,
      table.groupId,
      table.id,
    ),
    index("activities_org_id_group_id_starts_at_idx").on(
      table.orgId,
      table.groupId,
      table.startsAt,
      table.id,
    ),
    index("activities_public_published_idx")
      .on(table.orgId, table.startsAt, table.id)
      .where(
        sql`${table.publishedAt} is not null and ${table.archivedAt} is null`,
      ),
    check(
      "activities_title_not_blank",
      sql`length(btrim(${table.title})) > 0`,
    ),
    check(
      "activities_description_not_blank",
      sql`length(btrim(${table.description})) > 0`,
    ),
    check(
      "activities_location_not_blank",
      sql`length(btrim(${table.location})) > 0`,
    ),
    check(
      "activities_schedule_order_check",
      sql`${table.endsAt} >= ${table.startsAt}`,
    ),
    check(
      "activities_archive_check",
      sql`((${table.archivedAt} is null and ${table.archiveReason} is null) or (${table.archivedAt} is not null and ${table.archiveReason} is not null and length(btrim(${table.archiveReason})) > 0))`,
    ),
  ],
);
