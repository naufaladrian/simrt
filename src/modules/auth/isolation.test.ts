import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  setDatabaseForTests,
  type Database,
  type DatabaseConnection,
} from "@/db";
import { createDatabase } from "@/db/client";
import { scoped } from "@/lib/scope";
import { requireTestDatabase } from "@/test/db";
import { registerOrganization } from "./register";
import {
  auditLogs,
  groups,
  organizations,
  rolePermissions,
  roles,
  sessions,
  users,
} from "./schema";

const testDatabaseUrl = requireTestDatabase();
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

const PASSWORD = "KataSandi123";

describeWithDatabase("isolasi organisasi", () => {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
  let connection: DatabaseConnection;
  let db: Database;
  let orgAId: string;
  let orgBId: string;
  let adminAId: string;
  let adminBId: string;

  beforeAll(async () => {
    connection = createDatabase(testDatabaseUrl as string);
    setDatabaseForTests(connection);
    db = connection.db;

    const first = await registerOrganization({
      orgName: `RT Isolasi A ${suffix}`,
      rt: "030",
      rw: "031",
      admin: {
        name: "Admin A",
        username: `iso-a-${suffix}`,
        password: PASSWORD,
      },
    });
    const second = await registerOrganization({
      orgName: `RT Isolasi B ${suffix}`,
      rt: "032",
      rw: "033",
      admin: {
        name: "Admin B",
        username: `iso-b-${suffix}`,
        password: PASSWORD,
      },
    });

    if (!first.ok) {
      throw new Error(first.error);
    }
    if (!second.ok) {
      throw new Error(second.error);
    }

    orgAId = first.data.orgId;
    orgBId = second.data.orgId;
    adminAId = first.data.adminUserId;
    adminBId = second.data.adminUserId;
  });

  afterAll(async () => {
    const orgIds = [orgAId, orgBId];

    await db.delete(auditLogs).where(inArray(auditLogs.orgId, orgIds));
    await db.delete(sessions).where(inArray(sessions.orgId, orgIds));
    await db.delete(users).where(inArray(users.orgId, orgIds));
    await db
      .delete(rolePermissions)
      .where(inArray(rolePermissions.orgId, orgIds));
    await db.delete(roles).where(inArray(roles.orgId, orgIds));
    await db.delete(groups).where(inArray(groups.orgId, orgIds));
    await db
      .delete(organizations)
      .where(inArray(organizations.id, orgIds));

    setDatabaseForTests(undefined);
    await connection.pool.end();
  });

  it("memberi dua RT tipe kelompok yang sama dengan ID berbeda", async () => {
    const [groupsA, groupsB] = await Promise.all(
      [orgAId, orgBId].map((orgId) =>
        db
          .select({ id: groups.id, type: groups.type })
          .from(groups)
          .where(scoped(orgId).where(groups))
          .orderBy(groups.type),
      ),
    );

    expect(groupsA.map((group) => group.type)).toEqual(["bapak", "ibu"]);
    expect(groupsB.map((group) => group.type)).toEqual(["bapak", "ibu"]);
    const groupIds = new Set([...groupsA, ...groupsB].map((group) => group.id));
    expect(groupIds.size).toBe(4);
  });

  it("tidak dapat membaca roles, users, atau audit_logs organisasi lain", async () => {
    const roleRows = await db
      .select({ id: roles.id, orgId: roles.orgId })
      .from(roles)
      .where(scoped(orgAId).where(roles));
    expect(roleRows.length).toBeGreaterThan(0);
    expect(roleRows.every((row) => row.orgId === orgAId)).toBe(true);

    const userRows = await db
      .select({ id: users.id, orgId: users.orgId })
      .from(users)
      .where(scoped(orgAId).where(users));
    expect(userRows.map((row) => row.id)).toContain(adminAId);
    expect(userRows.map((row) => row.id)).not.toContain(adminBId);
    expect(userRows.every((row) => row.orgId === orgAId)).toBe(true);

    const auditRows = await db
      .select({ id: auditLogs.id, orgId: auditLogs.orgId })
      .from(auditLogs)
      .where(scoped(orgAId).where(auditLogs));
    expect(auditRows.length).toBeGreaterThan(0);
    expect(auditRows.every((row) => row.orgId === orgAId)).toBe(true);

    // Kondisi tambahan yang menyasar id milik organisasi B tetap tidak terlihat.
    const [roleB] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.orgId, orgBId), eq(roles.name, "Super Admin")))
      .limit(1);
    expect(roleB).toBeDefined();

    const crossOrgRows = await db
      .select({ id: roles.id })
      .from(roles)
      .where(scoped(orgAId).where(roles, eq(roles.id, roleB.id)));
    expect(crossOrgRows).toHaveLength(0);
  });

  it("values tidak bisa dipaksa menulis ke organisasi lain", async () => {
    const roleName = `Peran Curang ${suffix}`;
    const values = scoped(orgAId).values(roles, {
      orgId: orgBId,
      name: roleName,
    });

    const [inserted] = await db
      .insert(roles)
      .values(values)
      .returning({ id: roles.id, orgId: roles.orgId });

    expect(inserted.orgId).toBe(orgAId);

    const [row] = await db
      .select({ orgId: roles.orgId })
      .from(roles)
      .where(eq(roles.id, inserted.id));
    expect(row.orgId).toBe(orgAId);

    const leaked = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.orgId, orgBId), eq(roles.name, roleName)));
    expect(leaked).toHaveLength(0);
  });
});
