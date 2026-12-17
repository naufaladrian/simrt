import "server-only";

import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { getSessionPermissions } from "@/lib/permissions";
import { groupScoped, scoped } from "@/lib/scope";
import type { Session } from "@/lib/session";
import { groups, organizations, roles, users } from "./schema";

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
