import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  setDatabaseForTests,
  type Database,
  type DatabaseConnection,
} from "@/db";
import { createDatabase } from "@/db/client";
import { z } from "zod";
import { secureAction } from "@/lib/action";
import { groupScoped, scoped } from "@/lib/scope";
import { insertSession } from "@/lib/session";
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

const cookie = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => cookie.value ? { value: cookie.value } : undefined,
  }),
}));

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
  let adminASession: string;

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
    adminASession = first.data.sessionToken;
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
    const [group] = await db.select({ id: groups.id }).from(groups)
      .where(scoped(orgAId).where(groups, eq(groups.type, "bapak")));
    const values = scoped(orgAId).values(roles, {
      groupId: group.id,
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

  it("membatasi baca, ubah, dan tambah melalui secureAction ke kelompok akun", async () => {
    const [bapak, ibu] = await db.select({ id: groups.id }).from(groups)
      .where(scoped(orgAId).where(groups)).orderBy(groups.type);
    const [sekretaris] = await db.select({ id: roles.id }).from(roles)
      .where(groupScoped(orgAId, ibu.id).where(roles, eq(roles.name, "Sekretaris")));
    const [ibuUser] = await db.insert(users).values(
      groupScoped(orgAId, ibu.id).values(users, {
        roleId: sekretaris.id,
        name: "Sekretaris Ibu",
        username: `iso-ibu-${suffix}`,
        passwordHash: "hash-fiktif",
      }),
    ).returning({ id: users.id });
    const ibuSession = await insertSession(db, ibuUser.id, orgAId);

    const targetSchema = z.object({ id: z.uuid() });
    const read = secureAction({
      kind: "read",
      module: "warga",
      action: "lihat",
      schema: targetSchema,
      handler: ({ db, orgId, groupId, input }) => db.select({ id: users.id })
        .from(users)
        .where(groupScoped(orgId, groupId).where(users, eq(users.id, input.id))),
    });
    const rename = secureAction({
      kind: "write",
      module: "warga",
      action: "ubah",
      schema: targetSchema,
      audit: {
        action: "uji.ubah",
        entityType: "user",
        entityId: (rows: { id: string }[]) => rows[0]?.id ?? "tidak-ditemukan",
      },
      handler: ({ db, orgId, groupId, input }) => db.update(users)
        .set({ name: "Nama Baru" })
        .where(groupScoped(orgId, groupId).where(users, eq(users.id, input.id)))
        .returning({ id: users.id }),
    });
    const create = secureAction({
      kind: "write",
      module: "pengaturan",
      action: "tambah",
      schema: z.object({ name: z.string(), orgId: z.uuid(), groupId: z.uuid() }),
      audit: {
        action: "uji.tambah",
        entityType: "role",
        entityId: (row: { id: string }) => row.id,
      },
      handler: async ({ db, orgId, groupId, input }) => {
        const [row] = await db.insert(roles).values(groupScoped(orgId, groupId).values(roles, input))
          .returning({ id: roles.id, orgId: roles.orgId, groupId: roles.groupId });
        return row;
      },
    });

    for (const [token, ownId, otherId] of [
      [adminASession, adminAId, ibuUser.id],
      [ibuSession.token, ibuUser.id, adminAId],
    ]) {
      cookie.value = token;
      await expect(read({ id: ownId })).resolves.toEqual({ ok: true, data: [{ id: ownId }] });
      await expect(rename({ id: ownId })).resolves.toEqual({ ok: true, data: [{ id: ownId }] });
      for (const foreignId of [otherId, adminBId]) {
        await expect(read({ id: foreignId })).resolves.toEqual({ ok: true, data: [] });
        await expect(rename({ id: foreignId })).resolves.toEqual({ ok: true, data: [] });
      }
    }

    const clientInput = { name: "Peran Cakupan", orgId: orgBId, groupId: ibu.id };
    await expect(create(clientInput)).resolves.toMatchObject({ ok: false, code: "FORBIDDEN" });
    cookie.value = adminASession;
    await expect(create(clientInput)).resolves.toMatchObject({
      ok: true,
      data: { orgId: orgAId, groupId: bapak.id },
    });
  });

});
