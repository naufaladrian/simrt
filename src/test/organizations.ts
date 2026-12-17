import "server-only";

import type { Database } from "@/db";
import { groupScoped, scoped } from "@/lib/scope";
import { insertSession } from "@/lib/session";
import { getDefaultRoles } from "@/modules/auth/default-roles";
import { hashPassword } from "@/modules/auth/password";
import {
  auditLogs,
  groups,
  organizations,
  rolePermissions,
  roles,
  users,
} from "@/modules/auth/schema";

export type OrganizationFixtureInput = {
  orgName: string;
  slug: string;
  rt?: string;
  rw?: string;
  kelurahan?: string;
  kecamatan?: string;
  kota?: string;
  groupType?: "bapak" | "ibu";
  admin: {
    name: string;
    username: string;
    password?: string;
    passwordHash?: string;
  };
};

export type OrganizationFixtureResult = {
  orgId: string;
  slug: string;
  adminUserId: string;
  adminUsername: string;
  adminName: string;
  sessionToken: string;
  sessionExpiresAt: Date;
};

/**
 * Fixture database untuk test yang membutuhkan lebih dari satu organisasi.
 * Meniru data hasil pendaftaran tanpa melewati pembatasan registrasi tunggal.
 */
export async function createOrganizationFixture(
  db: Database,
  input: OrganizationFixtureInput,
): Promise<OrganizationFixtureResult> {
  const passwordHash =
    input.admin.passwordHash ??
    (input.admin.password
      ? await hashPassword(input.admin.password)
      : "hash-fiktif");

  return db.transaction(async (tx) => {
    const [org] = await tx
      .insert(organizations)
      .values({
        name: input.orgName,
        slug: input.slug,
        rt: input.rt ?? "001",
        rw: input.rw ?? "001",
        kelurahanDesa: input.kelurahan,
        kecamatan: input.kecamatan,
        kotaKabupaten: input.kota,
      })
      .returning({ id: organizations.id });

    const orgScope = scoped(org.id);
    const groupRows = await tx
      .insert(groups)
      .values([
        orgScope.values(groups, { type: "bapak" as const, name: "Bapak-bapak" }),
        orgScope.values(groups, { type: "ibu" as const, name: "Ibu-ibu" }),
      ])
      .returning({ id: groups.id, type: groups.type });

    const defaultRoles = getDefaultRoles();
    const permissionsByRole = new Map(
      defaultRoles.map((role) => [role.name, role.permissions]),
    );

    const roleRows = await tx
      .insert(roles)
      .values(
        groupRows.flatMap((group) =>
          defaultRoles.map((role) =>
            groupScoped(org.id, group.id).values(roles, {
              name: role.name,
              isDefaultAdmin: role.isDefaultAdmin,
            }),
          ),
        ),
      )
      .returning({
        id: roles.id,
        groupId: roles.groupId,
        name: roles.name,
        isDefaultAdmin: roles.isDefaultAdmin,
      });

    await tx.insert(rolePermissions).values(
      roleRows.flatMap((role) => {
        const permissions = permissionsByRole.get(role.name);
        if (!permissions) {
          throw new Error("Izin peran bawaan tidak ditemukan.");
        }

        return permissions.map((permission) =>
          groupScoped(org.id, role.groupId).values(rolePermissions, {
            roleId: role.id,
            module: permission.module,
            action: permission.action,
          }),
        );
      }),
    );

    const adminGroup = groupRows.find(
      (group) => group.type === (input.groupType ?? "bapak"),
    );
    const adminRole = roleRows.find(
      (role) => role.groupId === adminGroup?.id && role.isDefaultAdmin,
    );

    if (!adminRole) {
      throw new Error("Peran Super Admin tidak ditemukan.");
    }

    const [adminUser] = await tx
      .insert(users)
      .values(
        groupScoped(org.id, adminRole.groupId).values(users, {
          roleId: adminRole.id,
          username: input.admin.username,
          passwordHash,
          name: input.admin.name,
        }),
      )
      .returning({ id: users.id });

    await tx.insert(auditLogs).values(
      orgScope.values(auditLogs, {
        userId: adminUser.id,
        action: "org.registered",
        module: "auth",
        entityType: "organization",
        entityId: org.id,
        metadata: { slug: input.slug },
      }),
    );

    const session = await insertSession(tx, adminUser.id, org.id);

    return {
      orgId: org.id,
      slug: input.slug,
      adminUserId: adminUser.id,
      adminUsername: input.admin.username,
      adminName: input.admin.name,
      sessionToken: session.token,
      sessionExpiresAt: session.expiresAt,
    };
  });
}
