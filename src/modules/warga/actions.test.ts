import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { setDatabaseForTests, type DatabaseConnection } from "@/db";
import { createDatabase } from "@/db/client";
import {
  auditLogs, groups, organizations, residents, rolePermissions, roles, sessions, users,
} from "@/db/schema";
import type { ActionResult } from "@/lib/errors";
import { groupScoped, scoped } from "@/lib/scope";
import { insertSession } from "@/lib/session";
import { requireTestDatabase } from "@/test/db";
import { createOrganizationFixture } from "@/test/organizations";
import { archiveResident, createResident, restoreResident, updateResident } from "./actions";
import { getResident, listResidents } from "./queries";

const { cookie, revalidatePath } = vi.hoisted(() => ({
  cookie: { value: "" },
  revalidatePath: vi.fn(),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => cookie.value ? { value: cookie.value } : undefined,
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath }));

const testDatabaseUrl = requireTestDatabase();
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;
const fields = { name: "Warga Contoh", age: "0", address: " " };
const archiveReason = "Pindah tempat tinggal.";
const missing = { ok: false, code: "NOT_FOUND", error: "Data warga tidak tersedia." };

function readResult<T>(result: ActionResult<T>): T {
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

describeWithDatabase("aksi dan pembacaan Warga", () => {
  let connection: DatabaseConnection;
  const orgIds: string[] = [];
  let groupA: string;
  let groupB: string;
  let tokenA: string;
  let tokenB: string;
  let tokenOtherOrg: string;
  let tokenReader: string;

  async function register(tag: string) {
    const suffix = randomUUID().slice(0, 8);
    const result = await createOrganizationFixture(connection.db, {
      orgName: `RT Warga Uji ${tag}`,
      slug: `rt-warga-${tag}-${suffix}`,
      rt: "091",
      rw: "092",
      admin: {
        name: "Pengurus Uji",
        username: `warga-${tag}-${suffix}`,
      },
    });
    orgIds.push(result.orgId);
    return result;
  }

  async function createAccount(orgId: string, groupId: string, roleName: string) {
    const scope = groupScoped(orgId, groupId);
    const [role] = await connection.db.select({ id: roles.id }).from(roles)
      .where(scope.where(roles, eq(roles.name, roleName)));
    const [user] = await connection.db.insert(users).values(scope.values(users, {
      roleId: role.id,
      name: "Pengurus Uji",
      username: `uji-${randomUUID().slice(0, 8)}`,
      passwordHash: "hash-fiktif",
    })).returning({ id: users.id });
    return (await insertSession(connection.db, user.id, orgId)).token;
  }

  beforeAll(async () => {
    connection = createDatabase(testDatabaseUrl as string);
    setDatabaseForTests(connection);
    const first = await register("a");
    const second = await register("b");
    const orgGroups = await connection.db.select().from(groups)
      .where(scoped(first.orgId).where(groups)).orderBy(groups.type);
    [groupA, groupB] = orgGroups.map(({ id }) => id);
    tokenA = first.sessionToken;
    tokenB = await createAccount(first.orgId, groupB, "Sekretaris");
    tokenOtherOrg = second.sessionToken;
    tokenReader = await createAccount(first.orgId, groupA, "Bendahara");
  });

  beforeEach(() => {
    cookie.value = tokenA;
    revalidatePath.mockClear();
  });

  afterAll(async () => {
    if (!connection) return;
    const { db, pool } = connection;
    try {
      if (orgIds.length === 0) return;
      await db.delete(residents).where(inArray(residents.orgId, orgIds));
      await db.delete(auditLogs).where(inArray(auditLogs.orgId, orgIds));
      await db.delete(sessions).where(inArray(sessions.orgId, orgIds));
      await db.delete(users).where(inArray(users.orgId, orgIds));
      await db.delete(rolePermissions).where(inArray(rolePermissions.orgId, orgIds));
      await db.delete(roles).where(inArray(roles.orgId, orgIds));
      await db.delete(groups).where(inArray(groups.orgId, orgIds));
      await db.delete(organizations).where(inArray(organizations.id, orgIds));
    } finally {
      setDatabaseForTests(undefined);
      await pool.end();
    }
  });

  it("menjalankan siklus tambah, baca, ubah, arsip, dan pulihkan serta mencatat audit", async () => {
    const invalid = await createResident({ ...fields, age: "" });
    expect(invalid).toMatchObject({ ok: false, code: "VALIDATION" });
    const { id } = readResult(await createResident(fields));
    await expect(getResident({ id })).resolves.toMatchObject({
      ok: true, data: { name: fields.name, age: 0, address: null, archivedAt: null },
    });
    expect(readResult(await listResidents({ search: "contoh" })).rows.map((row) => row.id))
      .toContain(id);

    const updated = { name: "Warga Teladan", age: "12", address: "Gang Persen 100%" };
    expect(readResult(await updateResident({ id, ...updated, groupId: groupB }))).toEqual({ id });
    expect(readResult(await getResident({ id }))).toMatchObject({ ...updated, age: 12 });
    expect(readResult(await listResidents({ search: "persen 100%" })).rows.map((row) => row.id))
      .toEqual([id]);
    expect(readResult(await listResidents({ search: "_" })).rows).toHaveLength(0);
    await expect(restoreResident({ id })).resolves.toEqual(missing);
    await expect(archiveResident({ id, reason: " " })).resolves.toMatchObject({
      ok: false, code: "VALIDATION",
    });

    expect(readResult(await archiveResident({ id, reason: archiveReason }))).toEqual({ id });
    expect(readResult(await listResidents({ search: "Teladan" })).rows).toHaveLength(0);
    expect(readResult(await listResidents({ status: "archived", search: "Teladan" })))
      .toMatchObject({ rows: [{ id, archiveReason, archivedAt: expect.any(Date) }] });
    await expect(updateResident({ id, ...fields })).resolves.toEqual(missing);
    await expect(archiveResident({ id, reason: archiveReason })).resolves.toEqual(missing);

    expect(readResult(await restoreResident({ id }))).toEqual({ id });
    expect(readResult(await listResidents({ status: "archived", search: "Teladan" })).rows)
      .toHaveLength(0);
    expect(readResult(await listResidents({ search: "Teladan" })))
      .toMatchObject({ rows: [{ id, archivedAt: null, archiveReason: null }] });

    const audit = await connection.db.select().from(auditLogs)
      .where(scoped(orgIds[0]).where(auditLogs, eq(auditLogs.entityId, id)));
    expect(audit.map((row) => row.action).sort())
      .toEqual(["warga.arsip", "warga.pulihkan", "warga.tambah", "warga.ubah"]);
    expect(audit).toEqual(Array.from({ length: 4 }, () => expect.objectContaining({
      entityType: "warga", module: "warga", metadata: {}, userId: expect.any(String),
    })));
    expect(revalidatePath.mock.calls).toEqual(
      Array.from({ length: 4 }, () => [["/warga"], ["/beranda"]]).flat(),
    );
  });

  it("mengisolasi daftar, pencarian, detail dan perubahan untuk dua kelompok dan dua RT", async () => {
    const tokens = [tokenA, tokenB, tokenOtherOrg];
    const entries: { token: string; activeId: string; archivedId: string }[] = [];

    for (const [index, token] of tokens.entries()) {
      cookie.value = token;
      const forgedScope = { orgId: orgIds[1], groupId: groupB };
      const active = readResult(await createResident({
        ...fields, ...forgedScope, name: `Isolasi Uji ${index}`, address: `Lorong Isolasi ${index}`,
      }));
      const archived = readResult(await createResident({
        ...fields, ...forgedScope, name: `Isolasi Arsip ${index}`,
      }));
      readResult(await archiveResident({ id: archived.id, reason: archiveReason }));
      entries.push({ token, activeId: active.id, archivedId: archived.id });
    }

    revalidatePath.mockClear();
    const absentId = randomUUID();
    for (const own of entries) {
      cookie.value = own.token;
      const activeIds = readResult(await listResidents({})).rows.map((row) => row.id);
      expect(activeIds).toContain(own.activeId);
      expect(readResult(await listResidents({ search: "lorong isolasi" })).rows.map((row) => row.id))
        .toEqual([own.activeId]);
      expect(readResult(await listResidents({ status: "archived" })).rows.map((row) => row.id))
        .toEqual([own.archivedId]);
      expect(readResult(await listResidents({ status: "archived", search: "isolasi arsip" }))
        .rows.map((row) => row.id)).toEqual([own.archivedId]);
      expect(readResult(await getResident({ id: own.activeId }))?.id).toBe(own.activeId);

      for (const other of entries.filter(({ token }) => token !== own.token)) {
        expect(activeIds).not.toContain(other.activeId);
        for (const id of [other.activeId, other.archivedId, absentId]) {
          await expect(getResident({ id })).resolves.toEqual({ ok: true, data: null });
          await expect(updateResident({ id, ...fields })).resolves.toEqual(missing);
          await expect(archiveResident({ id, reason: archiveReason })).resolves.toEqual(missing);
          await expect(restoreResident({ id })).resolves.toEqual(missing);
        }
      }
    }
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("menolak semua aksi tulis untuk Bendahara dengan izin lihat warga", async () => {
    const { id } = readResult(await createResident({ ...fields, name: "Warga Izin Uji" }));
    revalidatePath.mockClear();
    cookie.value = tokenReader;
    const forbidden = { ok: false, code: "FORBIDDEN" };
    await expect(getResident({ id })).resolves.toMatchObject({ ok: true, data: { id } });
    await expect(listResidents({ search: "Izin Uji" })).resolves.toMatchObject({ ok: true, data: { rows: [{ id }] } });
    await expect(createResident(fields)).resolves.toMatchObject(forbidden);
    await expect(updateResident({ id, ...fields })).resolves.toMatchObject(forbidden);
    await expect(archiveResident({ id, reason: archiveReason })).resolves.toMatchObject(forbidden);
    expect(revalidatePath).not.toHaveBeenCalled();
    cookie.value = tokenA;
    readResult(await archiveResident({ id, reason: archiveReason }));
    revalidatePath.mockClear();
    cookie.value = tokenReader;
    await expect(restoreResident({ id })).resolves.toMatchObject(forbidden);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("database menolak umur negatif dan pasangan RT dengan kelompok milik RT lain", async () => {
    const base = { name: "Warga Kendala Uji", age: 0, orgId: orgIds[0], groupId: groupA };
    await expect(connection.db.insert(residents).values({ ...base, age: -1 }))
      .rejects.toMatchObject({ cause: { constraint: "residents_age_nonnegative" } });
    await expect(connection.db.insert(residents).values({ ...base, orgId: orgIds[1] }))
      .rejects.toMatchObject({ cause: { constraint: "residents_org_id_group_id_fk" } });
  });

  it("membagi hasil pencarian warga tanpa melewatkan nama yang sama", async () => {
    const search = "Warga Halaman";
    for (let i = 0; i < 26; i++) {
      readResult(await createResident({ ...fields, name: search }));
    }
    const first = readResult(await listResidents({ search }));
    const last = readResult(await listResidents({ search, page: 2 }));
    expect(first.hasNext).toBe(true);
    expect(first.rows).toHaveLength(25);
    expect(last.hasNext).toBe(false);
    expect(last.rows).toHaveLength(1);
    expect(new Set([...first.rows, ...last.rows].map(row => row.id)).size).toBe(26);
  });
});
