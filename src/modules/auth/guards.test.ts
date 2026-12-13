import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDatabase, getDb } from "@/db";
import { assertNotLastSuperAdmin } from "./guards";
import { hashPassword } from "./password";
import { organizations, roles, users } from "./schema";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (testDatabaseUrl) {
  process.env.DATABASE_URL = testDatabaseUrl;
}
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

describeWithDatabase("assertNotLastSuperAdmin", () => {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
  let orgId: string;
  let firstAdminId: string;
  let secondAdminId: string;
  let disabledAdminId: string;
  let archivedRoleAdminId: string;

  beforeAll(async () => {
    const db = getDb();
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
      ])
      .returning({ id: users.id });

    firstAdminId = inserted[0].id;
    secondAdminId = inserted[1].id;
    disabledAdminId = inserted[2].id;
    archivedRoleAdminId = inserted[3].id;
  });

  afterAll(async () => {
    const db = getDb();
    await db.delete(users).where(eq(users.orgId, orgId));
    await db.delete(roles).where(eq(roles.orgId, orgId));
    await db.delete(organizations).where(eq(organizations.id, orgId));
    await closeDatabase();
  });

  it("melempar LAST_SUPER_ADMIN bila admin terakhir, dan lolos bila ada admin aktif lain", async () => {
    const db = getDb();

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
});
