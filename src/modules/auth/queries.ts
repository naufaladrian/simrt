import "server-only";

import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import {
  getSessionPermissions,
  can,
  permissionActions,
  permissionModules,
  supportedActionsForModule,
  type PermissionAction,
  type PermissionModule,
} from "@/lib/permissions";
import { groupScoped, scoped } from "@/lib/scope";
import type { Session } from "@/lib/session";
import { getDefaultRoles, isDefaultRoleName } from "./default-roles";
import { isActiveSuperAdmin } from "./guards";
import { groups, organizations, rolePermissions, roles, users } from "./schema";

/** Registrasi hanya terbuka saat belum ada organisasi sama sekali. */
export async function isRegistrationOpen(): Promise<boolean> {
  const [organization] = await getDb()
    .select({ id: organizations.id })
    .from(organizations)
    .limit(1);

  return organization === undefined;
}

export async function getSessionGroupName(session: Session): Promise<string> {
  const { orgId, groupId } = session.user;
  const [group] = await getDb()
    .select({ name: groups.name })
    .from(groups)
    .where(scoped(orgId).where(groups, eq(groups.id, groupId)));

  return group.name;
}

export type SessionGroupIdentity = {
  name: string;
  type: "bapak" | "ibu";
};

export async function getSessionGroupIdentity(
  session: Session,
): Promise<SessionGroupIdentity | null> {
  const { orgId, groupId } = session.user;
  const [group] = await getDb()
    .select({ name: groups.name, type: groups.type })
    .from(groups)
    .where(scoped(orgId).where(groups, eq(groups.id, groupId)));

  return group ?? null;
}

export type SessionOrganizationIdentity = {
  name: string;
  rt: string;
  rw: string;
  kelurahanDesa: string | null;
  kecamatan: string | null;
  kotaKabupaten: string | null;
};

export async function getSessionOrganizationIdentity(
  session: Session,
): Promise<SessionOrganizationIdentity | null> {
  const [organization] = await getDb()
    .select({
      name: organizations.name,
      rt: organizations.rt,
      rw: organizations.rw,
      kelurahanDesa: organizations.kelurahanDesa,
      kecamatan: organizations.kecamatan,
      kotaKabupaten: organizations.kotaKabupaten,
    })
    .from(organizations)
    .where(eq(organizations.id, session.user.orgId))
    .limit(1);

  return organization ?? null;
}

export type GroupAccount = {
  id: string;
  name: string;
  username: string;
  roleId: string;
  roleName: string;
  status: "active" | "disabled";
};

export type GroupRoleOption = {
  id: string;
  name: string;
  isDefaultAdmin: boolean;
};

export type GroupAccountManagement = {
  groupName: string;
  accounts: GroupAccount[];
  roles: GroupRoleOption[];
};

/**
 * Data pengelolaan akun untuk kelompok sesi. Hanya Super Admin aktif yang
 * mendapat data; permintaan lain menerima null tanpa membaca daftar akun.
 */
export async function getGroupAccountManagement(
  session: Session,
): Promise<GroupAccountManagement | null> {
  const db = getDb();
  const { orgId, groupId, roleId } = session.user;

  const permissions = await getSessionPermissions(session);
  if (
    !(await isActiveSuperAdmin(db, { orgId, groupId, roleId })) &&
    !permissions?.isDefaultAdmin &&
    !can(permissions ?? { isDefaultAdmin: false, modules: {} }, "pengaturan", "kelolaKredensial")
  ) {
    return null;
  }

  const groupName = await getSessionGroupName(session);

  const accountRows = await db
    .select({
      id: users.id,
      name: users.name,
      username: users.username,
      roleId: users.roleId,
      roleName: roles.name,
      status: users.status,
      archivedAt: users.archivedAt,
    })
    .from(users)
    .innerJoin(
      roles,
      and(
        eq(roles.id, users.roleId),
        eq(roles.orgId, users.orgId),
        eq(roles.groupId, users.groupId),
      ),
    )
    .where(groupScoped(orgId, groupId).where(users))
    .orderBy(users.name, users.username);

  const roleRows = await db
    .select({
      id: roles.id,
      name: roles.name,
      isDefaultAdmin: roles.isDefaultAdmin,
    })
    .from(roles)
    .where(groupScoped(orgId, groupId).where(roles, isNull(roles.archivedAt)))
    .orderBy(desc(roles.isDefaultAdmin), roles.name);

  return {
    groupName,
    accounts: accountRows.map(({ archivedAt, status, ...account }) => ({
      ...account,
      status:
        status === "active" && archivedAt === null ? "active" : "disabled",
    })),
    roles: roleRows,
  };
}

export type FirstGroupAdminSetup = {
  isSuperAdmin: boolean;
  canCreate: boolean;
  targetGroupName: string | null;
};

/**
 * Menentukan apakah sesi boleh melihat form admin pertama kelompok pasangan.
 * Akun nonaktif atau terarsip tetap dihitung sebagai riwayat admin.
 */
export async function getFirstGroupAdminSetup(
  session: Session,
): Promise<FirstGroupAdminSetup> {
  const permissions = await getSessionPermissions(session);

  if (!permissions?.isDefaultAdmin) {
    return { isSuperAdmin: false, canCreate: false, targetGroupName: null };
  }

  const db = getDb();
  const { orgId, groupId } = session.user;
  const [sourceGroup] = await db
    .select({ type: groups.type })
    .from(groups)
    .where(scoped(orgId).where(groups, eq(groups.id, groupId)))
    .limit(1);

  if (!sourceGroup) {
    return { isSuperAdmin: true, canCreate: false, targetGroupName: null };
  }

  const targetType = sourceGroup.type === "bapak" ? "ibu" : "bapak";
  const [targetGroup] = await db
    .select({ id: groups.id, name: groups.name })
    .from(groups)
    .where(scoped(orgId).where(groups, eq(groups.type, targetType)))
    .limit(1);

  if (!targetGroup) {
    return { isSuperAdmin: true, canCreate: false, targetGroupName: null };
  }

  const [existingAdmin] = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(
      roles,
      and(
        eq(roles.id, users.roleId),
        eq(roles.orgId, users.orgId),
        eq(roles.groupId, users.groupId),
      ),
    )
    .where(
      groupScoped(orgId, targetGroup.id).where(
        users,
        eq(roles.isDefaultAdmin, true),
      ),
    )
    .limit(1);

  return {
    isSuperAdmin: true,
    canCreate: !existingAdmin,
    targetGroupName: targetGroup.name,
  };
}


export type GroupRolePermission = {
  module: PermissionModule;
  action: PermissionAction;
};

export type GroupRoleSummary = {
  id: string;
  name: string;
  description: string | null;
  isDefaultAdmin: boolean;
  isDefault: boolean;
  archived: boolean;
  archiveReason: string | null;
  permissions: GroupRolePermission[];
  userCount: number;
};

export type GroupPermissionMatrixRow = {
  module: PermissionModule;
  actions: PermissionAction[];
};

export type GroupRoleManagement = {
  groupName: string;
  roles: GroupRoleSummary[];
  permissionMatrix: GroupPermissionMatrixRow[];
};

export async function getSessionRoleName(session: Session): Promise<string> {
  const [role] = await getDb()
    .select({ name: roles.name })
    .from(roles)
    .where(
      groupScoped(session.user.orgId, session.user.groupId).where(
        roles,
        eq(roles.id, session.user.roleId),
      ),
    )
    .limit(1);
  return role?.name ?? "Peran tidak tersedia";
}

const moduleOrder = new Map(
  permissionModules.map((module, index) => [module, index]),
);
const actionOrder = new Map(
  permissionActions.map((action, index) => [action, index]),
);
const defaultRoleOrder = new Map(
  getDefaultRoles().map((role, index) => [role.name, index]),
);

/**
 * Daftar peran kelompok sesi (bawaan, khusus, dan arsip) beserta izinnya.
 * Hanya Super Admin aktif yang mendapat data; permintaan lain menerima null.
 */
export async function getGroupRoleManagement(
  session: Session,
): Promise<GroupRoleManagement | null> {
  const db = getDb();
  const { orgId, groupId, roleId } = session.user;

  if (!(await isActiveSuperAdmin(db, { orgId, groupId, roleId }))) {
    return null;
  }

  const scope = groupScoped(orgId, groupId);
  const [groupName, roleRows, permissionRows, userRows] = await Promise.all([
    getSessionGroupName(session),
    db
      .select({
        id: roles.id,
        name: roles.name,
        description: roles.description,
        isDefaultAdmin: roles.isDefaultAdmin,
        archivedAt: roles.archivedAt,
        archiveReason: roles.archiveReason,
      })
      .from(roles)
      .where(scope.where(roles)),
    db
      .select({
        roleId: rolePermissions.roleId,
        module: rolePermissions.module,
        action: rolePermissions.action,
      })
      .from(rolePermissions)
      .where(scope.where(rolePermissions)),
    db
      .select({ roleId: users.roleId })
      .from(users)
      .where(scope.where(users)),
  ]);

  const permissionsByRole = new Map<string, GroupRolePermission[]>();

  for (const row of permissionRows) {
    const list = permissionsByRole.get(row.roleId) ?? [];
    list.push({ module: row.module, action: row.action });
    permissionsByRole.set(row.roleId, list);
  }

  for (const list of permissionsByRole.values()) {
    list.sort((left, right) => {
      const moduleDifference =
        (moduleOrder.get(left.module) ?? 0) -
        (moduleOrder.get(right.module) ?? 0);

      if (moduleDifference !== 0) return moduleDifference;

      return (
        (actionOrder.get(left.action) ?? 0) -
        (actionOrder.get(right.action) ?? 0)
      );
    });
  }

  const userCountByRole = new Map<string, number>();

  for (const row of userRows) {
    userCountByRole.set(row.roleId, (userCountByRole.get(row.roleId) ?? 0) + 1);
  }

  const mappedRoles: GroupRoleSummary[] = roleRows.map((role) => {
    const archived = role.archivedAt !== null;

    return {
      id: role.id,
      name: role.name,
      description: role.description,
      isDefaultAdmin: role.isDefaultAdmin,
      isDefault: role.isDefaultAdmin || isDefaultRoleName(role.name),
      archived,
      archiveReason: role.archiveReason,
      permissions: permissionsByRole.get(role.id) ?? [],
      userCount: userCountByRole.get(role.id) ?? 0,
    };
  });

  mappedRoles.sort((left, right) => {
    if (left.archived !== right.archived) {
      return left.archived ? 1 : -1;
    }

    if (left.isDefault !== right.isDefault) {
      return left.isDefault ? -1 : 1;
    }

    if (left.isDefault && right.isDefault) {
      return (
        (defaultRoleOrder.get(left.name) ?? Number.MAX_SAFE_INTEGER) -
        (defaultRoleOrder.get(right.name) ?? Number.MAX_SAFE_INTEGER)
      );
    }

    return left.name.localeCompare(right.name, "id");
  });

  return {
    groupName,
    roles: mappedRoles,
    permissionMatrix: permissionModules.map((module) => ({
      module,
      actions: [...supportedActionsForModule(module)],
    })),
  };
}
