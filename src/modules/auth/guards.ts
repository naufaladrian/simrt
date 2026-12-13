import "server-only";

import { and, eq, isNull, ne } from "drizzle-orm";
import type { DbTransaction } from "@/db";
import { roles, users } from "./schema";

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
  const [target] = await tx
    .select({
      status: users.status,
      isDefaultAdmin: roles.isDefaultAdmin,
      roleArchivedAt: roles.archivedAt,
    })
    .from(users)
    .innerJoin(
      roles,
      and(eq(roles.id, users.roleId), eq(roles.orgId, users.orgId)),
    )
    .where(and(eq(users.orgId, orgId), eq(users.id, userId)))
    .limit(1);

  // Hanya pengguna aktif dengan peran admin yang tidak diarsipkan yang
  // memengaruhi jumlah Super Admin aktif.
  if (
    !target ||
    target.status !== "active" ||
    !target.isDefaultAdmin ||
    target.roleArchivedAt !== null
  ) {
    return;
  }

  const [otherAdmin] = await tx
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
        eq(roles.isDefaultAdmin, true),
        isNull(roles.archivedAt),
        ne(users.id, userId),
      ),
    )
    .limit(1);

  if (!otherAdmin) {
    throw new LastSuperAdminError();
  }
}
