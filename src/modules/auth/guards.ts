import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import type { DbTransaction } from "@/db";
import { auditLogs, roles, sessions, users } from "./schema";

export class LastSuperAdminError extends Error {
  readonly code = "LAST_SUPER_ADMIN" as const;

  constructor() {
    super("Organisasi harus memiliki minimal satu Super Admin aktif.");
    this.name = "LastSuperAdminError";
  }
}

/**
 * Mencegah organisasi kehilangan seluruh Super Admin aktif. Dipanggil sebelum
 * mengubah peran, menonaktifkan, atau mengarsipkan pengguna.
 */
export async function assertNotLastSuperAdmin(
  tx: DbTransaction,
  orgId: string,
  userId: string,
): Promise<void> {
  const activeAdmins = await tx
    .select({ id: users.id })
    .from(users)
    .innerJoin(
      roles,
      and(eq(roles.id, users.roleId), eq(roles.orgId, users.orgId)),
    )
    .where(
      and(
        eq(users.orgId, orgId),
        eq(users.status, "active"),
        isNull(users.archivedAt),
        eq(roles.isDefaultAdmin, true),
        isNull(roles.archivedAt),
      ),
    )
    .for("update");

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
  orgId: string,
  userId: string,
  actorUserId: string,
  options: { status: "disabled" },
): Promise<void> {
  await assertNotLastSuperAdmin(tx, orgId, userId);

  await tx
    .update(users)
    .set({ status: options.status })
    .where(and(eq(users.orgId, orgId), eq(users.id, userId)));

  await tx
    .delete(sessions)
    .where(and(eq(sessions.orgId, orgId), eq(sessions.userId, userId)));

  await tx.insert(auditLogs).values({
    orgId,
    userId: actorUserId,
    action: "user.revoked",
    module: "pengaturan",
    entityType: "user",
    entityId: userId,
    metadata: {},
  });
}
