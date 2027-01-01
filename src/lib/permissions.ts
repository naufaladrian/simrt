import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import { cache } from "react";
import type { Session } from "./session";

export const permissionModules = [
  "warga",
  "keuangan",
  "kegiatan",
  "dokumentasi",
  "struktur",
  "pengaturan",
] as const;

export const standardPermissionActions = [
  "lihat",
  "tambah",
  "ubah",
  "arsip",
  "publikasi",
  "ekspor",
] as const;

export const sensitiveResidentAction = "lihatSensitif";
export const manageCredentialsAction = "kelolaKredensial";

export const permissionActions = [
  ...standardPermissionActions,
  sensitiveResidentAction,
  manageCredentialsAction,
] as const;

export type PermissionModule = (typeof permissionModules)[number];
export type PermissionAction = (typeof permissionActions)[number];
export type StandardPermissionAction = (typeof standardPermissionActions)[number];

export function supportedActionsForModule(
  module: PermissionModule,
): readonly PermissionAction[] {
  if (module === "warga") return [...standardPermissionActions, sensitiveResidentAction];
  if (module === "pengaturan") {
    return [...standardPermissionActions, manageCredentialsAction];
  }
  return standardPermissionActions;
}

export type Permission =
  | { module: "warga"; action: StandardPermissionAction | typeof sensitiveResidentAction }
  | {
      module: "pengaturan";
      action: StandardPermissionAction | typeof manageCredentialsAction;
    }
  | {
      module: Exclude<PermissionModule, "warga" | "pengaturan">;
      action: StandardPermissionAction;
    };

export type Permissions = {
  isDefaultAdmin: boolean;
  modules: Partial<Record<PermissionModule, Set<PermissionAction>>>;
};

export function can(
  permissions: Permissions,
  module: PermissionModule,
  action: PermissionAction,
): boolean {
  if (permissions.isDefaultAdmin) {
    return true;
  }

  return permissions.modules[module]?.has(action) ?? false;
}

/**
 * Membaca izin sebuah peran dari database. Impor database dilakukan saat
 * fungsi dipanggil agar modul ini tetap aman diimpor oleh skema Drizzle.
 * Peran yang tidak ditemukan atau diarsipkan menghasilkan izin kosong.
 */
export async function loadPermissions(
  orgId: string,
  groupId: string,
  roleId: string,
): Promise<Permissions> {
  const { getDb } = await import("@/db");
  const { rolePermissions, roles } = await import("@/db/schema");

  const rows = await getDb()
    .select({
      isDefaultAdmin: roles.isDefaultAdmin,
      module: rolePermissions.module,
      action: rolePermissions.action,
    })
    .from(roles)
    .leftJoin(
      rolePermissions,
      and(
        eq(rolePermissions.roleId, roles.id),
        eq(rolePermissions.orgId, roles.orgId),
        eq(rolePermissions.groupId, roles.groupId),
      ),
    )
    .where(
      and(
        eq(roles.id, roleId),
        eq(roles.orgId, orgId),
        eq(roles.groupId, groupId),
        isNull(roles.archivedAt),
      ),
    );

  if (rows.length === 0) {
    return { isDefaultAdmin: false, modules: {} };
  }

  const permissions: Permissions = {
    isDefaultAdmin: rows[0]?.isDefaultAdmin ?? false,
    modules: {},
  };

  for (const row of rows) {
    if (!row.module || !row.action) {
      continue;
    }

    const actions =
      permissions.modules[row.module] ?? new Set<PermissionAction>();
    actions.add(row.action);
    permissions.modules[row.module] = actions;
  }

  return permissions;
}

/**
 * Sesi berbeda dengan organisasi, kelompok, dan peran yang sama berbagi
 * hasil izin dalam satu render.
 */
const loadRenderPermissions = cache(loadPermissions);

export async function getSessionPermissions(
  session?: Session,
): Promise<Permissions | null> {
  if (!session) {
    const { getSession } = await import("./session");
    session = (await getSession()) ?? undefined;
  }

  if (!session) {
    return null;
  }

  const { orgId, groupId, roleId } = session.user;
  return loadRenderPermissions(orgId, groupId, roleId);
}
