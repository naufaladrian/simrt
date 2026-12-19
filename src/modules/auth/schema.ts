import { sql } from "drizzle-orm";
import {
  boolean,
  check,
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
import {
  permissionActions,
  permissionModules,
  sensitiveResidentAction,
} from "../../lib/permissions";

export const permissionModule = pgEnum("permission_module", permissionModules);
export const permissionAction = pgEnum("permission_action", permissionActions);
export const userStatus = pgEnum("user_status", ["active", "disabled"]);
export const groupType = pgEnum("group_type", ["bapak", "ibu"]);

// Nama constraint unik dipakai untuk membedakan bentrok slug dan username.
export const ORGANIZATION_SLUG_UNIQUE_CONSTRAINT =
  "organizations_slug_unique";
export const USER_USERNAME_UNIQUE_CONSTRAINT = "users_username_unique";
export const ROLE_NAME_UNIQUE_CONSTRAINT = "roles_org_id_group_id_name_unique";

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  rt: text("rt").notNull(),
  rw: text("rw").notNull(),
  kelurahanDesa: text("kelurahan_desa"),
  kecamatan: text("kecamatan"),
  kotaKabupaten: text("kota_kabupaten"),
  address: text("address"),
  description: text("description"),
  rulesDraft: text("rules_draft").notNull().default(""),
  rulesPublished: text("rules_published"),
  rulesPublishedAt: timestamp("rules_published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const groups = pgTable(
  "groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    type: groupType("type").notNull(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("groups_org_id_type_unique").on(table.orgId, table.type),
    unique("groups_org_id_id_unique").on(table.orgId, table.id),
  ],
);

export const roles = pgTable(
  "roles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    groupId: uuid("group_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    isDefaultAdmin: boolean("is_default_admin").notNull().default(false),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    archiveReason: text("archive_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "roles_org_id_group_id_fk",
      columns: [table.orgId, table.groupId],
      foreignColumns: [groups.orgId, groups.id],
    }).onDelete("restrict"),
    unique("roles_org_id_group_id_name_unique").on(table.orgId, table.groupId, table.name),
    unique("roles_org_id_group_id_id_unique").on(table.orgId, table.groupId, table.id),
  ],
);

export const rolePermissions = pgTable(
  "role_permissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    groupId: uuid("group_id").notNull(),
    roleId: uuid("role_id").notNull(),
    module: permissionModule("module").notNull(),
    action: permissionAction("action").notNull(),
  },
  (table) => [
    foreignKey({
      name: "role_permissions_org_id_group_id_fk",
      columns: [table.orgId, table.groupId],
      foreignColumns: [groups.orgId, groups.id],
    }).onDelete("restrict"),
    unique("role_permissions_role_module_action_unique").on(
      table.roleId,
      table.module,
      table.action,
    ),
    index("role_permissions_org_id_group_id_role_id_idx").on(
      table.orgId,
      table.groupId,
      table.roleId,
    ),
    foreignKey({
      name: "role_permissions_org_id_group_id_role_id_fk",
      columns: [table.orgId, table.groupId, table.roleId],
      foreignColumns: [roles.orgId, roles.groupId, roles.id],
    }).onDelete("restrict"),
    check(
      "role_permissions_sensitive_residents_only",
      sql`${table.action} <> ${sensitiveResidentAction} or ${table.module} = 'warga'`.inlineParams(),
    ),
  ],
);

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    groupId: uuid("group_id").notNull(),
    roleId: uuid("role_id").notNull(),
    username: text("username").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    mustChangePassword: boolean("must_change_password").notNull().default(false),
    passwordChangedAt: timestamp("password_changed_at", { withTimezone: true }),
    name: text("name").notNull(),
    status: userStatus("status").notNull().default("active"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    archiveReason: text("archive_reason"),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "users_org_id_group_id_fk",
      columns: [table.orgId, table.groupId],
      foreignColumns: [groups.orgId, groups.id],
    }).onDelete("restrict"),
    unique("users_org_id_id_unique").on(table.orgId, table.id),
    index("users_org_id_group_id_role_id_idx").on(table.orgId, table.groupId, table.roleId),
    foreignKey({
      name: "users_org_id_group_id_role_id_fk",
      columns: [table.orgId, table.groupId, table.roleId],
      foreignColumns: [roles.orgId, roles.groupId, roles.id],
    }).onDelete("restrict"),
    check(
      "users_username_lowercase",
      sql`${table.username} = lower(${table.username})`,
    ),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    // Digest SHA-256 dalam format heksadesimal huruf kecil.
    id: text("id").primaryKey(),
    userId: uuid("user_id").notNull(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("sessions_org_id_user_id_idx").on(table.orgId, table.userId),
    foreignKey({
      name: "sessions_org_id_user_id_fk",
      columns: [table.orgId, table.userId],
      foreignColumns: [users.orgId, users.id],
    }).onDelete("restrict"),
    check("sessions_id_sha256_hex", sql`${table.id} ~ '^[0-9a-f]{64}$'`),
  ],
);

// Penghitung percobaan lintas organisasi (misalnya login per username+IP).
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull().default(0),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    blockedUntil: timestamp("blocked_until", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("rate_limits_expires_at_idx").on(table.expiresAt)],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    userId: uuid("user_id"),
    action: text("action").notNull(),
    module: text("module").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    // Penulis audit hanya mengisi metadata yang tidak mengandung data sensitif.
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("audit_logs_org_id_user_id_idx").on(table.orgId, table.userId),
    foreignKey({
      name: "audit_logs_org_id_user_id_fk",
      columns: [table.orgId, table.userId],
      foreignColumns: [users.orgId, users.id],
    }).onDelete("restrict"),
  ],
);
