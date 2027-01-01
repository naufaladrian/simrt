import "server-only";

import { eq } from "drizzle-orm";
import { secureAction } from "@/lib/action";
import { DomainError, mapDomainError, uniqueViolationConstraint } from "@/lib/errors";
import type { PermissionAction, PermissionModule } from "@/lib/permissions";
import { groupScoped } from "@/lib/scope";
import { isDefaultRoleName } from "./default-roles";
import { isActiveSuperAdmin } from "./guards";
import {
  rolePermissions,
  roles,
  ROLE_NAME_UNIQUE_CONSTRAINT,
  users,
} from "./schema";
import {
  archiveGroupRoleSchema,
  createGroupRoleSchema,
  updateGroupRoleSchema,
  type ArchiveGroupRoleInput,
  type CreateGroupRoleInput,
  type UpdateGroupRoleInput,
} from "./validators";

const FORBIDDEN_MESSAGE =
  "Hanya Super Admin aktif yang dapat mengelola peran dan izin.";
const ROLE_NOT_FOUND_MESSAGE = "Peran tidak ditemukan.";
const ROLE_ARCHIVED_MESSAGE = "Peran yang diarsipkan tidak dapat diubah.";
const ROLE_IN_USE_MESSAGE =
  "Peran masih digunakan oleh akun pengurus dan tidak dapat diarsipkan.";
const PROTECTED_SUPER_ADMIN_MESSAGE =
  "Peran Super Admin dilindungi dan tidak dapat diubah atau diarsipkan.";
const DEFAULT_ROLE_ARCHIVE_MESSAGE =
  "Peran bawaan tidak dapat diarsipkan.";
const DEFAULT_ROLE_NAME_LOCKED_MESSAGE =
  "Nama peran bawaan tidak dapat diubah.";
const ROLE_NAME_TAKEN_MESSAGE =
  "Nama peran sudah digunakan di kelompok ini.";
const DEFAULT_ARCHIVE_REASON = "Diarsipkan oleh Super Admin.";

export type GroupRolePermissionData = {
  module: PermissionModule;
  action: PermissionAction;
};

function mapRoleManagementError(error: unknown): {
  error: string;
  code: string;
} | null {
  const domainError = mapDomainError(error);
  if (domainError) return domainError;

  if (uniqueViolationConstraint(error) === ROLE_NAME_UNIQUE_CONSTRAINT) {
    return { error: ROLE_NAME_TAKEN_MESSAGE, code: "ROLE_NAME_TAKEN" };
  }

  return null;
}

async function requireSuperAdmin(
  db: Parameters<typeof isActiveSuperAdmin>[0],
  session: { user: { orgId: string; groupId: string; roleId: string } },
): Promise<void> {
  const allowed = await isActiveSuperAdmin(db, {
    orgId: session.user.orgId,
    groupId: session.user.groupId,
    roleId: session.user.roleId,
  });

  if (!allowed) {
    throw new DomainError("FORBIDDEN", FORBIDDEN_MESSAGE);
  }
}

type EditableRole = {
  name: string;
  isDefaultAdmin: boolean;
  archivedAt: Date | null;
};

function assertMutableRole(role: EditableRole): void {
  if (role.isDefaultAdmin) {
    throw new DomainError(
      "PROTECTED_ROLE",
      PROTECTED_SUPER_ADMIN_MESSAGE,
    );
  }

  if (role.archivedAt !== null) {
    throw new DomainError("ROLE_ARCHIVED", ROLE_ARCHIVED_MESSAGE);
  }
}

function assertUpdatableRole(role: EditableRole, nextName: string): void {
  assertMutableRole(role);

  // Nama peran bawaan dipakai untuk mengenali templat, jadi hanya izinnya
  // yang boleh diubah.
  if (isDefaultRoleName(role.name) && nextName !== role.name) {
    throw new DomainError(
      "DEFAULT_ROLE_NAME_LOCKED",
      DEFAULT_ROLE_NAME_LOCKED_MESSAGE,
    );
  }
}

function assertArchivableRole(role: EditableRole): void {
  assertMutableRole(role);

  if (isDefaultRoleName(role.name)) {
    throw new DomainError(
      "DEFAULT_ROLE_READONLY",
      DEFAULT_ROLE_ARCHIVE_MESSAGE,
    );
  }
}

function permissionKey(permission: GroupRolePermissionData): string {
  return `${permission.module}.${permission.action}`;
}

export type CreatedGroupRoleData = {
  roleId: string;
  name: string;
  description: string | null;
  permissions: GroupRolePermissionData[];
};

export const createGroupRole = secureAction<
  CreateGroupRoleInput,
  CreatedGroupRoleData
>({
  kind: "write",
  module: "pengaturan",
  action: "tambah",
  schema: createGroupRoleSchema,
  mapError: mapRoleManagementError,
  audit: {
    action: "role.created",
    entityType: "role",
    entityId: (data) => data.roleId,
    metadata: (data) => ({
      name: data.name,
      permissionCount: data.permissions.length,
      permissions: data.permissions.map(permissionKey),
    }),
  },
  handler: async ({ db, session, orgId, groupId, input }) => {
    await requireSuperAdmin(db, session);

    const scope = groupScoped(orgId, groupId);
    const description = input.description ?? null;
    const [created] = await db
      .insert(roles)
      .values(
        scope.values(roles, {
          name: input.name,
          description,
          // Peran khusus tidak pernah memiliki status Super Admin.
          isDefaultAdmin: false,
        }),
      )
      .returning({ id: roles.id });

    if (input.permissions.length > 0) {
      await db.insert(rolePermissions).values(
        input.permissions.map((permission) =>
          scope.values(rolePermissions, {
            roleId: created.id,
            module: permission.module,
            action: permission.action,
          }),
        ),
      );
    }

    return {
      roleId: created.id,
      name: input.name,
      description,
      permissions: input.permissions,
    };
  },
});

export type UpdatedGroupRoleData = CreatedGroupRoleData & {
  previousName: string;
};

export const updateGroupRole = secureAction<
  UpdateGroupRoleInput,
  UpdatedGroupRoleData
>({
  kind: "write",
  module: "pengaturan",
  action: "ubah",
  schema: updateGroupRoleSchema,
  mapError: mapRoleManagementError,
  audit: {
    action: "role.updated",
    entityType: "role",
    entityId: (data) => data.roleId,
    metadata: (data) => ({
      name: data.name,
      previousName: data.previousName,
      permissionCount: data.permissions.length,
      permissions: data.permissions.map(permissionKey),
    }),
  },
  handler: async ({ db, session, orgId, groupId, input }) => {
    await requireSuperAdmin(db, session);

    const scope = groupScoped(orgId, groupId);
    const [existing] = await db
      .select({
        id: roles.id,
        name: roles.name,
        isDefaultAdmin: roles.isDefaultAdmin,
        archivedAt: roles.archivedAt,
      })
      .from(roles)
      .where(scope.where(roles, eq(roles.id, input.roleId)))
      .limit(1)
      .for("update");

    if (!existing) {
      throw new DomainError("NOT_FOUND", ROLE_NOT_FOUND_MESSAGE);
    }

    assertUpdatableRole(existing, input.name);

    const description = input.description ?? null;
    await db
      .update(roles)
      .set({ name: input.name, description })
      .where(scope.where(roles, eq(roles.id, existing.id)));

    // Representasi repo menyimpan izin yang diberikan saja; izin yang dicabut
    // dihapus sehingga loadPermissions menolaknya secara default.
    await db
      .delete(rolePermissions)
      .where(
        scope.where(rolePermissions, eq(rolePermissions.roleId, existing.id)),
      );

    if (input.permissions.length > 0) {
      await db.insert(rolePermissions).values(
        input.permissions.map((permission) =>
          scope.values(rolePermissions, {
            roleId: existing.id,
            module: permission.module,
            action: permission.action,
          }),
        ),
      );
    }

    return {
      roleId: existing.id,
      name: input.name,
      previousName: existing.name,
      description,
      permissions: input.permissions,
    };
  },
});

export type ArchivedGroupRoleData = {
  roleId: string;
  name: string;
  archiveReason: string;
};

export const archiveGroupRole = secureAction<
  ArchiveGroupRoleInput,
  ArchivedGroupRoleData
>({
  kind: "write",
  module: "pengaturan",
  action: "arsip",
  schema: archiveGroupRoleSchema,
  mapError: mapRoleManagementError,
  audit: {
    action: "role.archived",
    entityType: "role",
    entityId: (data) => data.roleId,
    metadata: (data) => ({
      name: data.name,
      archiveReason: data.archiveReason,
    }),
  },
  handler: async ({ db, session, orgId, groupId, input }) => {
    await requireSuperAdmin(db, session);

    const scope = groupScoped(orgId, groupId);
    // Kunci baris peran yang sama dengan alur pemasangan peran agar
    // pengarsipan dan pemasangan bersamaan tidak saling mendahului.
    const [existing] = await db
      .select({
        id: roles.id,
        name: roles.name,
        isDefaultAdmin: roles.isDefaultAdmin,
        archivedAt: roles.archivedAt,
      })
      .from(roles)
      .where(scope.where(roles, eq(roles.id, input.roleId)))
      .limit(1)
      .for("update");

    if (!existing) {
      throw new DomainError("NOT_FOUND", ROLE_NOT_FOUND_MESSAGE);
    }

    assertArchivableRole(existing);

    const [inUse] = await db
      .select({ id: users.id })
      .from(users)
      .where(scope.where(users, eq(users.roleId, existing.id)))
      .limit(1);

    if (inUse) {
      throw new DomainError("ROLE_IN_USE", ROLE_IN_USE_MESSAGE);
    }

    const archiveReason = input.reason ?? DEFAULT_ARCHIVE_REASON;
    const [archived] = await db
      .update(roles)
      .set({ archivedAt: new Date(), archiveReason })
      .where(scope.where(roles, eq(roles.id, existing.id)))
      .returning({ id: roles.id });

    if (!archived) {
      throw new DomainError("NOT_FOUND", ROLE_NOT_FOUND_MESSAGE);
    }

    return {
      roleId: existing.id,
      name: existing.name,
      archiveReason,
    };
  },
});
