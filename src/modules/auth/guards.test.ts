import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDatabase,
  type Database,
  type DatabaseConnection,
} from "@/db/client";
import { requireTestDatabase } from "@/test/db";
import { assertNotLastSuperAdmin, revokeUser } from "./guards";
import { hashPassword } from "./password";
import { auditLogs, organizations, roles, sessions, users } from "./schema";

const testDatabaseUrl = requireTestDatabase();
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

describeWithDatabase("assertNotLastSuperAdmin", () => {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
  let connection: DatabaseConnection;
  let db: Database;
  let orgId: string;
  let firstAdminId: string;
  let secondAdminId: string;
  let disabledAdminId: string;
  let archivedRoleAdminId: string;
  let archivedUserAdminId: string;

  beforeAll(async () => {
    connection = createDatabase(testDatabaseUrl as string);
    db = connection.db;
    const [org] = await db
      .insert(organizations)
      .values({
        name: `RT Guard ${suffix}`,
        slug: `rt-guard-${suffix}`,
        rt: "020",
        rw: "021",
      })
      .returning({ id: organizations.id });
    orgId = org.id;

    const [activeRole, archivedRole] = await db
      .insert(roles)
      .values([
        { orgId, name: "Super Admin", isDefaultAdmin: true },
        {
          orgId,
          name: "Super Admin Arsip",
          isDefaultAdmin: true,
          archivedAt: new Date(),
        },
      ])
      .returning({ id: roles.id });

    const passwordHash = await hashPassword("KataSandi123");
    const inserted = await db
      .insert(users)
      .values([
        {
          orgId,
          roleId: activeRole.id,
          username: `guard-admin-${suffix}`,
          name: "Admin Satu",
          passwordHash,
          status: "active",
        },
        {
          orgId,
          roleId: activeRole.id,
          username: `guard-admin-2-${suffix}`,
          name: "Admin Dua",
          passwordHash,
          status: "active",
        },
        {
          orgId,
          roleId: activeRole.id,
          username: `guard-disabled-${suffix}`,
          name: "Admin Nonaktif",
          passwordHash,
          status: "disabled",
        },
        {
          orgId,
          roleId: archivedRole.id,
          username: `guard-archived-${suffix}`,
          name: "Admin Peran Arsip",
          passwordHash,
          status: "active",
        },
        {
          orgId,
          roleId: activeRole.id,
          username: `guard-user-archived-${suffix}`,
          name: "Admin Terarsip",
          passwordHash,
          status: "active",
          archivedAt: new Date(),
        },
      ])
      .returning({ id: users.id });

    firstAdminId = inserted[0].id;
    secondAdminId = inserted[1].id;
    disabledAdminId = inserted[2].id;
    archivedRoleAdminId = inserted[3].id;
    archivedUserAdminId = inserted[4].id;
  });

  afterAll(async () => {
    await db.delete(auditLogs).where(eq(auditLogs.orgId, orgId));
    await db.delete(sessions).where(eq(sessions.orgId, orgId));
    await db.delete(users).where(eq(users.orgId, orgId));
    await db.delete(roles).where(eq(roles.orgId, orgId));
    await db.delete(organizations).where(eq(organizations.id, orgId));
    await connection.pool.end();
  });

  it("melempar LAST_SUPER_ADMIN bila admin terakhir, dan lolos bila ada admin aktif lain", async () => {
    // Hanya Admin Satu yang aktif; admin nonaktif dan peran arsip tidak dihitung.
    await db
      .update(users)
      .set({ status: "disabled" })
      .where(eq(users.id, secondAdminId));

    await expect(
      db.transaction((tx) =>
        assertNotLastSuperAdmin(tx, orgId, firstAdminId),
      ),
    ).rejects.toMatchObject({ code: "LAST_SUPER_ADMIN" });

    // Pengguna yang bukan admin aktif tidak memicu pemeriksaan.
    await expect(
      db.transaction((tx) =>
        assertNotLastSuperAdmin(tx, orgId, disabledAdminId),
      ),
    ).resolves.toBeUndefined();
    await expect(
      db.transaction((tx) =>
        assertNotLastSuperAdmin(tx, orgId, archivedRoleAdminId),
      ),
    ).resolves.toBeUndefined();
    await expect(
      db.transaction((tx) =>
        assertNotLastSuperAdmin(tx, orgId, archivedUserAdminId),
      ),
    ).resolves.toBeUndefined();

    await db
      .update(users)
      .set({ status: "active" })
      .where(eq(users.id, secondAdminId));

    await expect(
      db.transaction((tx) =>
        assertNotLastSuperAdmin(tx, orgId, firstAdminId),
      ),
    ).resolves.toBeUndefined();
  });

  it("revokeUser menonaktifkan pengguna dan mencabut semua sesinya", async () => {
    const suffix2 = randomUUID().replace(/-/g, "").slice(0, 8);
    const [role] = await db
      .insert(roles)
      .values({ orgId, name: `Peran Revoke ${suffix2}` })
      .returning({ id: roles.id });
    const [target] = await db
      .insert(users)
      .values({
        orgId,
        roleId: role.id,
        username: `revoke-${suffix2}`,
        name: "Target Revoke",
        passwordHash: "hash-fiktif",
        status: "active",
      })
      .returning({ id: users.id });

    await db.insert(sessions).values([
      { id: "a".repeat(64), userId: target.id, orgId, expiresAt: new Date(Date.now() + 60_000) },
      { id: "b".repeat(64), userId: target.id, orgId, expiresAt: new Date(Date.now() + 60_000) },
    ]);

    await db.transaction((tx) =>
      revokeUser(tx, orgId, target.id, firstAdminId, { status: "disabled" }),
    );

    const [userRow] = await db
      .select({ status: users.status })
      .from(users)
      .where(eq(users.id, target.id));
    const remainingSessions = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, target.id));
    const [auditRow] = await db
      .select({
        userId: auditLogs.userId,
        action: auditLogs.action,
        module: auditLogs.module,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
      })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.orgId, orgId),
          eq(auditLogs.action, "user.revoked"),
          eq(auditLogs.entityId, target.id),
        ),
      )
      .limit(1);

    expect(userRow.status).toBe("disabled");
    expect(remainingSessions).toHaveLength(0);
    expect(auditRow).toEqual({
      userId: firstAdminId,
      action: "user.revoked",
      module: "pengaturan",
      entityType: "user",
      entityId: target.id,
    });
  });

  it("revokeUser menolak admin terakhir", async () => {
    await db
      .update(users)
      .set({ status: "active" })
      .where(eq(users.id, firstAdminId));
    await db
      .update(users)
      .set({ status: "disabled" })
      .where(eq(users.id, secondAdminId));

    await expect(
      db.transaction((tx) =>
        revokeUser(tx, orgId, firstAdminId, firstAdminId, {
          status: "disabled",
        }),
      ),
    ).rejects.toMatchObject({ code: "LAST_SUPER_ADMIN" });

    const [stillActive] = await db
      .select({ status: users.status })
      .from(users)
      .where(eq(users.id, firstAdminId));
    expect(stillActive.status).toBe("active");

    await db
      .update(users)
      .set({ status: "active" })
      .where(eq(users.id, secondAdminId));
  });

  it("dua revokeUser paralel pada dua admin terakhir: tepat satu berhasil", async () => {
    await db
      .update(users)
      .set({ status: "active" })
      .where(eq(users.id, firstAdminId));
    await db
      .update(users)
      .set({ status: "active" })
      .where(eq(users.id, secondAdminId));

    const results = await Promise.allSettled([
      db.transaction((tx) =>
        revokeUser(tx, orgId, firstAdminId, firstAdminId, {
          status: "disabled",
        }),
      ),
      db.transaction((tx) =>
        revokeUser(tx, orgId, secondAdminId, firstAdminId, {
          status: "disabled",
        }),
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const rows = await db
      .select({ id: users.id, status: users.status })
      .from(users)
      .where(eq(users.orgId, orgId));
    const activeAdmins = rows.filter(
      (r) =>
        (r.id === firstAdminId || r.id === secondAdminId) &&
        r.status === "active",
    );
    expect(activeAdmins).toHaveLength(1);
  });
});
