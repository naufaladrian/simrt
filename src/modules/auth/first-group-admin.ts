import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import { secureAction } from "@/lib/action";
import { groupScoped, scoped } from "@/lib/scope";
import { getDefaultRoles } from "./default-roles";
import { hashPassword } from "./password";
import {
  groups,
  rolePermissions,
  roles,
  USER_USERNAME_UNIQUE_CONSTRAINT,
  users,
} from "./schema";
import {
  firstGroupAdminSchema,
  normalizeUsername,
  type FirstGroupAdminInput,
} from "./validators";

const USERNAME_TAKEN_MESSAGE = "Username sudah digunakan.";
const FORBIDDEN_MESSAGE =
  "Hanya Super Admin aktif yang dapat membuat admin pertama kelompok pasangan.";
const TARGET_GROUP_MISSING_MESSAGE = "Kelompok pasangan tidak ditemukan.";
const TARGET_GROUP_HAS_ADMIN_MESSAGE =
  "Kelompok tujuan sudah memiliki akun Super Admin.";
const ADMIN_ROLE_MISSING_MESSAGE =
  "Peran Super Admin kelompok tujuan tidak tersedia.";

class FirstGroupAdminError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "FirstGroupAdminError";
  }
}

function databaseErrorValue(
  error: unknown,
  property: "code" | "constraint",
): string | undefined {
  let current: unknown = error;

  for (let depth = 0; depth < 5; depth += 1) {
    if (typeof current !== "object" || current === null) {
      return undefined;
    }

    const value = (current as Record<string, unknown>)[property];
    if (typeof value === "string") {
      return value;
    }

    current = (current as { cause?: unknown }).cause;
  }

  return undefined;
}

function uniqueViolationConstraint(error: unknown): string | null {
  if (databaseErrorValue(error, "code") !== "23505") {
    return null;
  }

  return databaseErrorValue(error, "constraint") ?? null;
}

function mapFirstGroupAdminError(error: unknown): {
  error: string;
  code: string;
} | null {
  if (error instanceof FirstGroupAdminError) {
    return { error: error.message, code: error.code };
  }

  if (uniqueViolationConstraint(error) === USER_USERNAME_UNIQUE_CONSTRAINT) {
    return { error: USERNAME_TAKEN_MESSAGE, code: "USERNAME_TAKEN" };
  }

  return null;
}

export type FirstGroupAdminData = {
  userId: string;
  groupId: string;
  groupType: "bapak" | "ibu";
  groupName: string;
  username: string;
};

export const firstGroupAdminAction = secureAction<
  FirstGroupAdminInput,
  FirstGroupAdminData
>({
  kind: "write",
  module: "pengaturan",
  action: "tambah",
  schema: firstGroupAdminSchema,
  mapError: mapFirstGroupAdminError,
  audit: {
    action: "user.firstAdmin.created",
    entityType: "user",
    entityId: (data) => data.userId,
    metadata: (data) => ({
      groupId: data.groupId,
      groupType: data.groupType,
    }),
  },
  handler: async ({ db, session, orgId, groupId, input }) => {
    const scope = scoped(orgId);

    // Pastikan aktor benar-benar Super Admin, bukan sekadar pemegang izin
    // pengaturan.tambah dari peran kustom.
    const [actorRole] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(
        groupScoped(orgId, groupId).where(
          roles,
          eq(roles.id, session.user.roleId),
          eq(roles.isDefaultAdmin, true),
          isNull(roles.archivedAt),
        ),
      )
      .limit(1);

    if (!actorRole) {
      throw new FirstGroupAdminError(FORBIDDEN_MESSAGE, "FORBIDDEN");
    }

    const [sourceGroup] = await db
      .select({ type: groups.type })
      .from(groups)
      .where(scope.where(groups, eq(groups.id, groupId)))
      .limit(1);

    if (!sourceGroup) {
      throw new FirstGroupAdminError(TARGET_GROUP_MISSING_MESSAGE, "NOT_FOUND");
    }

    const targetType = sourceGroup.type === "bapak" ? "ibu" : "bapak";

    // Kunci kelompok tujuan agar dua permintaan bersamaan diproses berurutan.
    const [targetGroup] = await db
      .select({ id: groups.id, type: groups.type, name: groups.name })
      .from(groups)
      .where(scope.where(groups, eq(groups.type, targetType)))
      .for("update")
      .limit(1);

    if (!targetGroup) {
      throw new FirstGroupAdminError(TARGET_GROUP_MISSING_MESSAGE, "NOT_FOUND");
    }

    // Akun nonaktif atau terarsip tetap dihitung agar kelompok yang pernah
    // memiliki Super Admin tidak bisa diambil alih lewat alur ini.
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

    if (existingAdmin) {
      throw new FirstGroupAdminError(
        TARGET_GROUP_HAS_ADMIN_MESSAGE,
        "GROUP_HAS_ADMIN",
      );
    }

    const expectedRoles = getDefaultRoles();
    const existingRoles = await db
      .select({ name: roles.name })
      .from(roles)
      .where(groupScoped(orgId, targetGroup.id).where(roles));
    const existingRoleNames = new Set(existingRoles.map((role) => role.name));
    const missingRoles = expectedRoles.filter(
      (role) => !existingRoleNames.has(role.name),
    );

    if (missingRoles.length > 0) {
      const insertedRoles = await db
        .insert(roles)
        .values(
          missingRoles.map((role) =>
            groupScoped(orgId, targetGroup.id).values(roles, {
              name: role.name,
              isDefaultAdmin: role.isDefaultAdmin,
            }),
          ),
        )
        .returning({ id: roles.id, name: roles.name });

      const permissions = insertedRoles.flatMap((role) => {
        const definition = missingRoles.find(
          (candidate) => candidate.name === role.name,
        );

        return (definition?.permissions ?? []).map((permission) =>
          groupScoped(orgId, targetGroup.id).values(rolePermissions, {
            roleId: role.id,
            module: permission.module,
            action: permission.action,
          }),
        );
      });

      if (permissions.length > 0) {
        await db.insert(rolePermissions).values(permissions);
      }
    }

    const activeRoles = await db
      .select({
        id: roles.id,
        name: roles.name,
        isDefaultAdmin: roles.isDefaultAdmin,
      })
      .from(roles)
      .where(
        groupScoped(orgId, targetGroup.id).where(roles, isNull(roles.archivedAt)),
      );
    const adminRole =
      activeRoles.find(
        (role) => role.isDefaultAdmin && role.name === "Super Admin",
      ) ?? activeRoles.find((role) => role.isDefaultAdmin);

    if (!adminRole) {
      throw new FirstGroupAdminError(
        ADMIN_ROLE_MISSING_MESSAGE,
        "ADMIN_ROLE_MISSING",
      );
    }

    const username = normalizeUsername(input.username);

    if (!username) {
      throw new FirstGroupAdminError(
        "Username tidak valid.",
        "VALIDATION",
      );
    }

    // Username unik secara global, sehingga pengecekan ini sengaja tidak
    // dibatasi organisasi.
    const [existingUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, username))
      .limit(1);

    if (existingUser) {
      throw new FirstGroupAdminError(USERNAME_TAKEN_MESSAGE, "USERNAME_TAKEN");
    }

    const passwordHash = await hashPassword(input.password);
    const [createdUser] = await db
      .insert(users)
      .values(
        groupScoped(orgId, targetGroup.id).values(users, {
          roleId: adminRole.id,
          username,
          passwordHash,
          name: input.name,
        }),
      )
      .returning({ id: users.id });

    return {
      userId: createdUser.id,
      groupId: targetGroup.id,
      groupType: targetGroup.type,
      groupName: targetGroup.name,
      username,
    };
  },
});
