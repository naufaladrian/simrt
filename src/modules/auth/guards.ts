import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import type { Database, DbTransaction } from "@/db";
import { groupScoped, scoped } from "@/lib/scope";
import type { SessionUser } from "@/lib/session";
import { auditLogs, groups, roles, sessions, users } from "./schema";

type DbExecutor = Database | DbTransaction;
type ActorScope = Pick<SessionUser, "orgId" | "groupId">;
type SessionRoleScope = Pick<SessionUser, "orgId" | "groupId" | "roleId">;

/** Memastikan peran sesi adalah Super Admin aktif di kelompoknya sendiri. */
export async function isActiveSuperAdmin(
  db: DbExecutor,
  { orgId, groupId, roleId }: SessionRoleScope,
): Promise<boolean> {
  const [role] = await db
    .select({ id: roles.id })
    .from(roles)
    .where(
      groupScoped(orgId, groupId).where(
        roles,
        eq(roles.id, roleId),
        eq(roles.isDefaultAdmin, true),
        isNull(roles.archivedAt),
      ),
    )
    .limit(1);

  return role !== undefined;
}

export class LastSuperAdminError extends Error {
  readonly code = "LAST_SUPER_ADMIN" as const;

  constructor() {
    super("Kelompok harus memiliki minimal satu Super Admin aktif.");
    this.name = "LastSuperAdminError";
  }
}

/**
 * Mencegah kelompok kehilangan seluruh Super Admin aktif. Dipanggil sebelum
 * mengubah peran, menonaktifkan, atau mengarsipkan pengguna.
 */
export async function assertNotLastSuperAdmin(
  tx: DbTransaction,
  { orgId, groupId }: ActorScope,
  userId: string,
): Promise<void> {
  const scope = groupScoped(orgId, groupId);

  // Kunci kelompok sebelum membaca admin agar perubahan paralel dinilai berurutan.
  await tx.select({ id: groups.id })
    .from(groups)
    .where(scoped(orgId).where(groups, eq(groups.id, groupId)))
    .for("no key update");

  const [target] = await tx.select({ id: users.id })
    .from(users)
    .where(scope.where(users, eq(users.id, userId)))
    .for("no key update");

  if (!target) {
    throw new Error("Pengguna tidak ditemukan.");
  }

  const activeAdmins = await tx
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
      scope.where(
        users,
        eq(users.status, "active"),
        isNull(users.archivedAt),
        eq(roles.isDefaultAdmin, true),
        isNull(roles.archivedAt),
      ),
    );

  const isTargetActiveAdmin = activeAdmins.some((row) => row.id === userId);

  if (!isTargetActiveAdmin) {
    return;
  }

  if (activeAdmins.length <= 1) {
    throw new LastSuperAdminError();
  }
}

export async function revokeUser(
  tx: DbTransaction,
  actor: ActorScope & Pick<SessionUser, "id">,
  userId: string,
  options: { status: "disabled"; skipAudit?: boolean },
): Promise<void> {
  const { orgId, groupId } = actor;
  await assertNotLastSuperAdmin(tx, actor, userId);

  await tx
    .update(users)
    .set({ status: options.status })
    .where(groupScoped(orgId, groupId).where(users, eq(users.id, userId)));

  await tx
    .delete(sessions)
    .where(scoped(orgId).where(sessions, eq(sessions.userId, userId)));

  if (!options.skipAudit) {
    await tx.insert(auditLogs).values({
      orgId,
      userId: actor.id,
      action: "user.revoked",
      module: "pengaturan",
      entityType: "user",
      entityId: userId,
      metadata: {},
    });
  }
}
