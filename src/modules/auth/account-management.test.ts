import type { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setDatabaseForTests, type Database, type DatabaseConnection } from "@/db";
import { createDatabase } from "@/db/client";
import { can, loadPermissions } from "@/lib/permissions";
import { groupScoped, scoped } from "@/lib/scope";
import {
  getSession,
  insertSession,
  SESSION_COOKIE_NAME,
} from "@/lib/session";
import { requireTestDatabase } from "@/test/db";
import { createOrganizationFixture } from "@/test/organizations";
import {
  changeGroupAccountRoleAction,
  createGroupAccountAction,
  disableGroupAccountAction,
  loginAction,
} from "./actions";
import { hashPassword, verifyPassword } from "./password";
import { getGroupAccountManagement } from "./queries";
import { hashRateLimitKey } from "./rate-limit";
import {
  auditLogs,
  groups,
  organizations,
  rateLimits,
  rolePermissions,
  roles,
  sessions,
  users,
} from "./schema";

const mocks = vi.hoisted(() => {
  const jar = new Map<string, string>();

  return {
    jar,
    revalidatePath: vi.fn(),
    storageKey: Symbol.for("simrt-account-management-test-cookies"),
    cookies: async () => ({
      get(name: string) {
        const value = jar.get(name);
        return value === undefined ? undefined : { name, value };
      },
      set(name: string, value: string) {
        jar.set(name, value);
      },
      delete(name: string) {
        jar.delete(name);
      },
    }),
  };
});

vi.mock("next/headers", async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  const globalStore = globalThis as typeof globalThis & {
    [key: symbol]: unknown;
  };

  if (!globalStore[mocks.storageKey]) {
    globalStore[mocks.storageKey] = new AsyncLocalStorage<Map<string, string>>();
  }
  const storage = globalStore[mocks.storageKey] as AsyncLocalStorage<
    Map<string, string>
  >;

  return {
    headers: async () => new Headers(),
    cookies: async () => {
      const active = storage.getStore() ?? mocks.jar;

      return {
        get(name: string) {
          const value = active.get(name);
          return value === undefined ? undefined : { name, value };
        },
        set(name: string, value: string) {
          active.set(name, value);
        },
        delete(name: string) {
          active.delete(name);
        },
      };
    },
  };
});

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const testDatabaseUrl = requireTestDatabase();
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;
const PASSWORD = "KataSandi123";
const OTHER_PASSWORD = "KataSandi456";

type GroupRow = { id: string; type: "bapak" | "ibu"; name: string };

describeWithDatabase("pengelolaan akun pengurus", () => {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
  const createdOrgIds: string[] = [];
  const trackedRateLimitKeys = new Set<string>();
  let connection: DatabaseConnection;
  let db: Database;

  beforeAll(() => {
    connection = createDatabase(testDatabaseUrl as string);
    setDatabaseForTests(connection);
    db = connection.db;
  });

  beforeEach(() => {
    mocks.jar.clear();
    mocks.revalidatePath.mockClear();
  });

  afterAll(async () => {
    if (createdOrgIds.length > 0) {
      await db.delete(auditLogs).where(inArray(auditLogs.orgId, createdOrgIds));
      await db.delete(sessions).where(inArray(sessions.orgId, createdOrgIds));
      await db.delete(users).where(inArray(users.orgId, createdOrgIds));
      await db
        .delete(rolePermissions)
        .where(inArray(rolePermissions.orgId, createdOrgIds));
      await db.delete(roles).where(inArray(roles.orgId, createdOrgIds));
      await db.delete(groups).where(inArray(groups.orgId, createdOrgIds));
      await db
        .delete(organizations)
        .where(inArray(organizations.id, createdOrgIds));
    }

    if (trackedRateLimitKeys.size > 0) {
      await db
        .delete(rateLimits)
        .where(inArray(rateLimits.key, [...trackedRateLimitKeys]));
    }

    setDatabaseForTests(undefined);
    await connection.pool.end();
  });

  async function registerOrg(label: string, groupType: "bapak" | "ibu" = "bapak") {
    const adminUsername = `admin-${label}-${suffix}`;
    const result = await createOrganizationFixture(db, {
      orgName: `RT ${label} ${suffix}`,
      slug: `rt-${label}-${suffix}`,
      rt: "080",
      rw: "081",
      groupType,
      admin: {
        name: `Admin ${label}`,
        username: adminUsername,
        password: PASSWORD,
      },
    });

    createdOrgIds.push(result.orgId);
    mocks.jar.set(SESSION_COOKIE_NAME, result.sessionToken);

    return { ...result, adminUsername };
  }

  async function getGroups(orgId: string): Promise<{
    bapak: GroupRow;
    ibu: GroupRow;
  }> {
    const rows = await db
      .select({ id: groups.id, type: groups.type, name: groups.name })
      .from(groups)
      .where(scoped(orgId).where(groups));
    const bapak = rows.find((row) => row.type === "bapak");
    const ibu = rows.find((row) => row.type === "ibu");

    if (!bapak || !ibu) {
      throw new Error("Kelompok uji tidak lengkap.");
    }

    return { bapak, ibu };
  }

  async function getRoleByName(orgId: string, groupId: string, name: string) {
    const [role] = await db
      .select({ id: roles.id, name: roles.name })
      .from(roles)
      .where(groupScoped(orgId, groupId).where(roles, eq(roles.name, name)))
      .limit(1);

    if (!role) {
      throw new Error(`Peran ${name} tidak ditemukan.`);
    }

    return role;
  }

  async function createUser(
    orgId: string,
    groupId: string,
    roleId: string,
    username: string,
    name = "Pengguna Uji",
  ) {
    const [user] = await db
      .insert(users)
      .values(
        groupScoped(orgId, groupId).values(users, {
          roleId,
          username,
          name,
          passwordHash: await hashPassword(PASSWORD),
        }),
      )
      .returning({ id: users.id, username: users.username });

    return user;
  }

  async function getAuditRows(orgId: string, action: string) {
    return db
      .select({
        userId: auditLogs.userId,
        action: auditLogs.action,
        module: auditLogs.module,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        metadata: auditLogs.metadata,
      })
      .from(auditLogs)
      .where(and(eq(auditLogs.orgId, orgId), eq(auditLogs.action, action)));
  }

  it("menampilkan akun dan peran aktif kelompok sesi hanya untuk Super Admin", async () => {
    const org = await registerOrg("daftar");
    const { bapak, ibu } = await getGroups(org.orgId);
    const bendahara = await getRoleByName(org.orgId, bapak.id, "Bendahara");
    const archivedRole = await db
      .insert(roles)
      .values(
        groupScoped(org.orgId, bapak.id).values(roles, {
          name: `Peran Arsip ${suffix}`,
          archivedAt: new Date(),
        }),
      )
      .returning({ id: roles.id });

    const bendaharaUser = await createUser(
      org.orgId,
      bapak.id,
      bendahara.id,
      `bendahara-daftar-${suffix}`,
      "Bendahara Daftar",
    );
    await createUser(
      org.orgId,
      ibu.id,
      (await getRoleByName(org.orgId, ibu.id, "Bendahara")).id,
      `bendahara-ibu-${suffix}`,
      "Bendahara Ibu",
    );
    const orgB = await registerOrg("daftar-b");
    const groupsB = await getGroups(orgB.orgId);
    await createUser(
      orgB.orgId,
      groupsB.bapak.id,
      (await getRoleByName(orgB.orgId, groupsB.bapak.id, "Bendahara")).id,
      `bendahara-b-${suffix}`,
      "Bendahara RT Lain",
    );

    mocks.jar.set(SESSION_COOKIE_NAME, org.sessionToken);
    const session = await getSession();

    if (!session) {
      throw new Error("Sesi uji tidak ditemukan.");
    }

    const overview = await getGroupAccountManagement(session);

    expect(overview?.groupName).toBe("Bapak-bapak");
    expect(overview?.accounts.map((account) => account.username)).toEqual(
      expect.arrayContaining([org.adminUsername, bendaharaUser.username]),
    );
    expect(overview?.accounts.map((account) => account.username)).not.toContain(
      `bendahara-ibu-${suffix}`,
    );
    expect(overview?.accounts.map((account) => account.username)).not.toContain(
      `bendahara-b-${suffix}`,
    );
    expect(
      overview?.accounts.find((account) => account.id === bendaharaUser.id),
    ).toMatchObject({
      name: "Bendahara Daftar",
      username: bendaharaUser.username,
      roleName: "Bendahara",
      status: "active",
    });
    expect(overview?.accounts.every((account) => account.id !== undefined)).toBe(
      true,
    );
    expect(
      overview?.roles.map((role) => role.name).sort(),
    ).toEqual(
      expect.arrayContaining([
        "Super Admin",
        "Sekretaris",
        "Bendahara",
        "Seksi Kegiatan",
        "Ketua",
      ]),
    );
    expect(overview?.roles.map((role) => role.id)).not.toContain(
      archivedRole[0].id,
    );

    mocks.jar.set(SESSION_COOKIE_NAME, "");
    const bendaharaSession = await insertSession(db, bendaharaUser.id, org.orgId);
    mocks.jar.set(SESSION_COOKIE_NAME, bendaharaSession.token);
    const nonAdminSession = await getSession();

    if (!nonAdminSession) {
      throw new Error("Sesi non-admin tidak ditemukan.");
    }

    await expect(getGroupAccountManagement(nonAdminSession)).resolves.toBeNull();
  });

  it("menambah akun Bendahara, akun dapat masuk dan mengakses Keuangan, sesi pembuat tetap", async () => {
    const org = await registerOrg("tambah");
    const { bapak } = await getGroups(org.orgId);
    const bendahara = await getRoleByName(org.orgId, bapak.id, "Bendahara");
    const username = `bendahara-baru-${suffix}`;

    const result = await createGroupAccountAction({
      name: "Bendahara Baru",
      username: `  ${username.toUpperCase()}  `,
      roleId: bendahara.id,
      password: OTHER_PASSWORD,
    });

    expect(result).toMatchObject({
      ok: true,
      data: {
        username,
        name: "Bendahara Baru",
        groupId: bapak.id,
        roleId: bendahara.id,
        roleName: "Bendahara",
      },
    });
    if (!result.ok) throw new Error(result.error);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/pengaturan");

    const [created] = await db
      .select({
        id: users.id,
        orgId: users.orgId,
        groupId: users.groupId,
        roleId: users.roleId,
        status: users.status,
        archivedAt: users.archivedAt,
        passwordHash: users.passwordHash,
      })
      .from(users)
      .where(eq(users.id, result.data.userId));

    expect(created).toMatchObject({
      orgId: org.orgId,
      groupId: bapak.id,
      roleId: bendahara.id,
      status: "active",
      archivedAt: null,
    });
    expect(created.passwordHash).not.toBe(OTHER_PASSWORD);
    await expect(
      verifyPassword(created.passwordHash, OTHER_PASSWORD),
    ).resolves.toBe(true);

    const logs = await getAuditRows(org.orgId, "user.created");
    expect(logs).toHaveLength(1);
    expect(logs[0]).toEqual({
      userId: org.adminUserId,
      action: "user.created",
      module: "pengaturan",
      entityType: "user",
      entityId: result.data.userId,
      metadata: {
        groupId: bapak.id,
        roleId: bendahara.id,
        username,
      },
    });
    expect(JSON.stringify(logs)).not.toContain(OTHER_PASSWORD);

    // Sesi Super Admin pembuat tidak berubah.
    await expect(getSession()).resolves.toMatchObject({
      user: { id: org.adminUserId, orgId: org.orgId, groupId: bapak.id },
    });

    trackedRateLimitKeys.add(
      hashRateLimitKey(`login:pair:${username}:noip`),
    );
    trackedRateLimitKeys.add(hashRateLimitKey(`login:account:${username}`));

    await expect(
      loginAction({ username: username.toUpperCase(), password: OTHER_PASSWORD }),
    ).resolves.toEqual({ ok: true, data: { mustChangePassword: false } });

    const newSession = await getSession();
    expect(newSession).toMatchObject({
      user: {
        id: result.data.userId,
        orgId: org.orgId,
        groupId: bapak.id,
        roleId: bendahara.id,
        username,
      },
    });

    const permissions = await loadPermissions(
      org.orgId,
      bapak.id,
      newSession?.user.roleId ?? "",
    );
    expect(can(permissions, "keuangan", "lihat")).toBe(true);
    expect(can(permissions, "keuangan", "tambah")).toBe(true);
    expect(can(permissions, "pengaturan", "tambah")).toBe(false);
    expect(can(permissions, "warga", "tambah")).toBe(false);
  });

  it("menangani bentrok username global lintas RT melalui constraint database", async () => {
    const orgA = await registerOrg("duplikat-a");
    const { bapak: bapakA } = await getGroups(orgA.orgId);
    const bendaharaA = await getRoleByName(orgA.orgId, bapakA.id, "Bendahara");
    const username = `global-${suffix}`;

    const first = await createGroupAccountAction({
      name: "Akun Pertama",
      username,
      roleId: bendaharaA.id,
      password: OTHER_PASSWORD,
    });
    expect(first).toMatchObject({ ok: true, data: { username } });

    const orgB = await registerOrg("duplikat-b");
    const { bapak: bapakB } = await getGroups(orgB.orgId);
    const bendaharaB = await getRoleByName(orgB.orgId, bapakB.id, "Bendahara");
    mocks.revalidatePath.mockClear();

    const duplicate = await createGroupAccountAction({
      name: "Akun Kedua",
      username: username.toUpperCase(),
      roleId: bendaharaB.id,
      password: PASSWORD,
    });

    expect(duplicate).toEqual({
      ok: false,
      error: "Username sudah digunakan.",
      code: "USERNAME_TAKEN",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    const usersInB = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.orgId, orgB.orgId), eq(users.username, username)));
    expect(usersInB).toHaveLength(0);
    await expect(getAuditRows(orgB.orgId, "user.created")).resolves.toEqual([]);
  });

  it("memvalidasi input tambah akun", async () => {
    const org = await registerOrg("validasi");
    const { bapak } = await getGroups(org.orgId);
    const bendahara = await getRoleByName(org.orgId, bapak.id, "Bendahara");

    const result = await createGroupAccountAction({
      name: " ",
      username: "Tidak Valid!",
      roleId: bendahara.id,
      password: "pendek",
    });

    expect(result).toMatchObject({ ok: false, code: "VALIDATION" });
    if (result.ok) throw new Error("Input tidak valid seharusnya ditolak.");
    expect(result.fieldErrors?.name).toEqual(["Nama wajib diisi."]);
    expect(result.fieldErrors?.username).toEqual([
      "Username hanya boleh berisi huruf, angka, titik, garis bawah, atau strip.",
    ]);
    expect(result.fieldErrors?.password).toEqual([
      "Kata sandi minimal 8 karakter.",
    ]);
  });

  it("menolak tanpa sesi dan pengguna selain Super Admin meski punya izin pengaturan", async () => {
    const org = await registerOrg("otorisasi");
    const { bapak } = await getGroups(org.orgId);
    const bendahara = await getRoleByName(org.orgId, bapak.id, "Bendahara");

    mocks.jar.clear();
    await expect(
      createGroupAccountAction({
        name: "Tanpa Sesi",
        username: `tanpa-sesi-${suffix}`,
        roleId: bendahara.id,
        password: OTHER_PASSWORD,
      }),
    ).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });

    const [customRole] = await db
      .insert(roles)
      .values(
        groupScoped(org.orgId, bapak.id).values(roles, {
          name: `Pengelola Akun ${suffix}`,
        }),
      )
      .returning({ id: roles.id });
    await db.insert(rolePermissions).values(
      (["tambah", "ubah", "arsip"] as const).map((action) =>
        groupScoped(org.orgId, bapak.id).values(rolePermissions, {
          roleId: customRole.id,
          module: "pengaturan" as const,
          action,
        }),
      ),
    );
    const customUser = await createUser(
      org.orgId,
      bapak.id,
      customRole.id,
      `pengelola-${suffix}`,
      "Pengelola Akun",
    );
    const customSession = await insertSession(db, customUser.id, org.orgId);
    mocks.jar.set(SESSION_COOKIE_NAME, customSession.token);

    await expect(
      createGroupAccountAction({
        name: "Ditolak",
        username: `ditolak-${suffix}`,
        roleId: bendahara.id,
        password: OTHER_PASSWORD,
      }),
    ).resolves.toMatchObject({ ok: false, code: "FORBIDDEN" });
    await expect(
      changeGroupAccountRoleAction({
        userId: org.adminUserId,
        roleId: bendahara.id,
      }),
    ).resolves.toMatchObject({ ok: false, code: "FORBIDDEN" });
    await expect(
      disableGroupAccountAction({ userId: org.adminUserId }),
    ).resolves.toMatchObject({ ok: false, code: "FORBIDDEN" });

    const denied = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, `ditolak-${suffix}`));
    expect(denied).toHaveLength(0);
    const [admin] = await db
      .select({ roleId: users.roleId, status: users.status })
      .from(users)
      .where(eq(users.id, org.adminUserId));
    expect(admin.status).toBe("active");
    expect(admin.roleId).not.toBe(bendahara.id);
    await expect(getAuditRows(org.orgId, "user.created")).resolves.toEqual([]);
    await expect(getAuditRows(org.orgId, "user.role.changed")).resolves.toEqual(
      [],
    );
    await expect(getAuditRows(org.orgId, "user.revoked")).resolves.toEqual([]);
  });

  it("memperlakukan akun dan peran di luar scope sebagai data tidak ditemukan", async () => {
    const orgA = await registerOrg("scope-a");
    const groupsA = await getGroups(orgA.orgId);
    const bendaharaA = await getRoleByName(orgA.orgId, groupsA.bapak.id, "Bendahara");
    const archivedA = await db
      .insert(roles)
      .values(
        groupScoped(orgA.orgId, groupsA.bapak.id).values(roles, {
          name: `Arsip Scope ${suffix}`,
          archivedAt: new Date(),
        }),
      )
      .returning({ id: roles.id });
    const bendaharaIbuA = await getRoleByName(
      orgA.orgId,
      groupsA.ibu.id,
      "Bendahara",
    );
    const otherGroupUser = await createUser(
      orgA.orgId,
      groupsA.ibu.id,
      bendaharaIbuA.id,
      `ibu-scope-${suffix}`,
      "Akun Ibu",
    );
    const orgB = await registerOrg("scope-b");
    const groupsB = await getGroups(orgB.orgId);
    const bendaharaB = await getRoleByName(orgB.orgId, groupsB.bapak.id, "Bendahara");
    mocks.jar.set(SESSION_COOKIE_NAME, orgA.sessionToken);

    const missingId = randomUUID();
    const missingChange = await changeGroupAccountRoleAction({
      userId: missingId,
      roleId: bendaharaA.id,
    });
    const otherGroupChange = await changeGroupAccountRoleAction({
      userId: otherGroupUser.id,
      roleId: bendaharaA.id,
    });
    const otherOrgChange = await changeGroupAccountRoleAction({
      userId: orgB.adminUserId,
      roleId: bendaharaA.id,
    });
    expect(otherGroupChange).toEqual(missingChange);
    expect(otherOrgChange).toEqual(missingChange);
    expect(missingChange).toMatchObject({ ok: false, code: "NOT_FOUND" });

    const otherGroupDisable = await disableGroupAccountAction({
      userId: otherGroupUser.id,
    });
    const missingDisable = await disableGroupAccountAction({
      userId: missingId,
    });
    const otherOrgDisable = await disableGroupAccountAction({
      userId: orgB.adminUserId,
    });
    expect(otherGroupDisable).toEqual(missingDisable);
    expect(otherOrgDisable).toEqual(missingDisable);
    expect(missingDisable).toMatchObject({ ok: false, code: "NOT_FOUND" });

    const foreignRole = await createGroupAccountAction({
      name: "Peran Asing",
      username: `peran-asing-${suffix}`,
      roleId: bendaharaB.id,
      password: OTHER_PASSWORD,
    });
    const otherGroupRole = await createGroupAccountAction({
      name: "Peran Kelompok Lain",
      username: `peran-ibu-${suffix}`,
      roleId: bendaharaIbuA.id,
      password: OTHER_PASSWORD,
    });
    const archivedRole = await createGroupAccountAction({
      name: "Peran Arsip",
      username: `peran-arsip-${suffix}`,
      roleId: archivedA[0].id,
      password: OTHER_PASSWORD,
    });
    expect(foreignRole).toMatchObject({ ok: false, code: "ROLE_NOT_FOUND" });
    expect(otherGroupRole).toMatchObject({ ok: false, code: "ROLE_NOT_FOUND" });
    expect(archivedRole).toMatchObject({ ok: false, code: "ROLE_NOT_FOUND" });

    const roleFromOtherGroup = await changeGroupAccountRoleAction({
      userId: orgA.adminUserId,
      roleId: bendaharaIbuA.id,
    });
    expect(roleFromOtherGroup).toMatchObject({
      ok: false,
      code: "ROLE_NOT_FOUND",
    });

    const [ibuUserAfter] = await db
      .select({ roleId: users.roleId, status: users.status })
      .from(users)
      .where(eq(users.id, otherGroupUser.id));
    expect(ibuUserAfter).toEqual({
      roleId: bendaharaIbuA.id,
      status: "active",
    });
    const [adminBAfter] = await db
      .select({ roleId: users.roleId, status: users.status })
      .from(users)
      .where(eq(users.id, orgB.adminUserId));
    expect(adminBAfter.status).toBe("active");
    const adminBSessions = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, orgB.adminUserId));
    expect(adminBSessions.length).toBeGreaterThan(0);
  });

  it("mengubah peran, mencatat audit, dan izin lama berhenti berlaku pada permintaan berikutnya", async () => {
    const org = await registerOrg("ubah-peran");
    const { bapak } = await getGroups(org.orgId);
    const sekretaris = await getRoleByName(org.orgId, bapak.id, "Sekretaris");
    const bendahara = await getRoleByName(org.orgId, bapak.id, "Bendahara");
    const created = await createGroupAccountAction({
      name: "Pengurus Ubah",
      username: `ubah-peran-${suffix}`,
      roleId: sekretaris.id,
      password: OTHER_PASSWORD,
    });
    if (!created.ok) throw new Error(created.error);
    const targetSession = await insertSession(db, created.data.userId, org.orgId);
    mocks.revalidatePath.mockClear();

    // Permintaan sebelum perubahan peran memakai izin Sekretaris.
    mocks.jar.set(SESSION_COOKIE_NAME, targetSession.token);
    const sebelum = await getSession();
    const oldPermissions = await loadPermissions(
      org.orgId,
      bapak.id,
      sebelum?.user.roleId ?? "",
    );
    expect(can(oldPermissions, "kegiatan", "tambah")).toBe(true);
    expect(can(oldPermissions, "keuangan", "tambah")).toBe(false);
    expect(can(oldPermissions, "pengaturan", "ubah")).toBe(true);

    mocks.jar.set(SESSION_COOKIE_NAME, org.sessionToken);
    const changed = await changeGroupAccountRoleAction({
      userId: created.data.userId,
      roleId: bendahara.id,
    });

    expect(changed).toMatchObject({
      ok: true,
      data: {
        userId: created.data.userId,
        username: created.data.username,
        previousRoleId: sekretaris.id,
        roleId: bendahara.id,
        roleName: "Bendahara",
      },
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/pengaturan");

    const [row] = await db
      .select({ roleId: users.roleId })
      .from(users)
      .where(eq(users.id, created.data.userId));
    expect(row.roleId).toBe(bendahara.id);

    const logs = await getAuditRows(org.orgId, "user.role.changed");
    expect(logs).toHaveLength(1);
    expect(logs[0]).toEqual({
      userId: org.adminUserId,
      action: "user.role.changed",
      module: "pengaturan",
      entityType: "user",
      entityId: created.data.userId,
      metadata: {
        groupId: bapak.id,
        username: created.data.username,
        previousRoleId: sekretaris.id,
        roleId: bendahara.id,
      },
    });

    // Sesi tetap ada, tetapi permintaan berikutnya membaca peran baru.
    mocks.jar.set(SESSION_COOKIE_NAME, targetSession.token);
    const sesudah = await getSession();
    expect(sesudah?.user.roleId).toBe(bendahara.id);
    const newPermissions = await loadPermissions(
      org.orgId,
      bapak.id,
      sesudah?.user.roleId ?? "",
    );
    expect(can(newPermissions, "keuangan", "tambah")).toBe(true);
    expect(can(newPermissions, "kegiatan", "tambah")).toBe(false);
    expect(can(newPermissions, "pengaturan", "ubah")).toBe(false);
  });

  it("menonaktifkan akun, mencabut semua sesinya, menolak login, dan mencatat audit", async () => {
    const org = await registerOrg("nonaktif");
    const { bapak } = await getGroups(org.orgId);
    const bendahara = await getRoleByName(org.orgId, bapak.id, "Bendahara");
    const created = await createGroupAccountAction({
      name: "Akan Nonaktif",
      username: `nonaktif-${suffix}`,
      roleId: bendahara.id,
      password: OTHER_PASSWORD,
    });
    if (!created.ok) throw new Error(created.error);
    const sessionOne = await insertSession(db, created.data.userId, org.orgId);
    const sessionTwo = await insertSession(db, created.data.userId, org.orgId);
    mocks.revalidatePath.mockClear();

    mocks.jar.set(SESSION_COOKIE_NAME, org.sessionToken);
    const disabled = await disableGroupAccountAction({
      userId: created.data.userId,
    });

    expect(disabled).toMatchObject({
      ok: true,
      data: {
        userId: created.data.userId,
        username: created.data.username,
        groupId: bapak.id,
        roleId: bendahara.id,
      },
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/pengaturan");

    const [row] = await db
      .select({ status: users.status })
      .from(users)
      .where(eq(users.id, created.data.userId));
    expect(row.status).toBe("disabled");
    await expect(
      db
        .select({ id: sessions.id })
        .from(sessions)
        .where(eq(sessions.userId, created.data.userId)),
    ).resolves.toEqual([]);

    const logs = await getAuditRows(org.orgId, "user.revoked");
    expect(logs).toHaveLength(1);
    expect(logs[0]).toEqual({
      userId: org.adminUserId,
      action: "user.revoked",
      module: "pengaturan",
      entityType: "user",
      entityId: created.data.userId,
      metadata: {
        groupId: bapak.id,
        username: created.data.username,
        roleId: bendahara.id,
        status: "disabled",
      },
    });
    expect(JSON.stringify(logs)).not.toContain(OTHER_PASSWORD);

    mocks.jar.set(SESSION_COOKIE_NAME, sessionOne.token);
    await expect(getSession()).resolves.toBeNull();
    mocks.jar.set(SESSION_COOKIE_NAME, sessionTwo.token);
    await expect(getSession()).resolves.toBeNull();

    trackedRateLimitKeys.add(
      hashRateLimitKey(`login:pair:${created.data.username}:noip`),
    );
    trackedRateLimitKeys.add(
      hashRateLimitKey(`login:account:${created.data.username}`),
    );
    await expect(
      loginAction({
        username: created.data.username,
        password: OTHER_PASSWORD,
      }),
    ).resolves.toEqual({
      ok: false,
      error: "Username atau password salah",
    });

    // Sesi Super Admin pelaku tetap aktif.
    mocks.jar.set(SESSION_COOKIE_NAME, org.sessionToken);
    await expect(getSession()).resolves.toMatchObject({
      user: { id: org.adminUserId, orgId: org.orgId, groupId: bapak.id },
    });

    await expect(
      disableGroupAccountAction({ userId: created.data.userId }),
    ).resolves.toMatchObject({ ok: false, code: "ALREADY_DISABLED" });
  });

  it("menolak mengubah peran atau menonaktifkan Super Admin terakhir", async () => {
    const org = await registerOrg("terakhir");
    const { bapak } = await getGroups(org.orgId);
    const bendahara = await getRoleByName(org.orgId, bapak.id, "Bendahara");
    mocks.jar.set(SESSION_COOKIE_NAME, org.sessionToken);

    await expect(
      changeGroupAccountRoleAction({
        userId: org.adminUserId,
        roleId: bendahara.id,
      }),
    ).resolves.toEqual({
      ok: false,
      error: "Kelompok harus memiliki minimal satu Super Admin aktif.",
      code: "LAST_SUPER_ADMIN",
    });
    await expect(
      disableGroupAccountAction({ userId: org.adminUserId }),
    ).resolves.toEqual({
      ok: false,
      error: "Kelompok harus memiliki minimal satu Super Admin aktif.",
      code: "LAST_SUPER_ADMIN",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    const [admin] = await db
      .select({ roleId: users.roleId, status: users.status })
      .from(users)
      .where(eq(users.id, org.adminUserId));
    expect(admin.status).toBe("active");
    expect(admin.roleId).not.toBe(bendahara.id);
    const adminSessions = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, org.adminUserId));
    expect(adminSessions.length).toBeGreaterThan(0);
    await expect(getAuditRows(org.orgId, "user.role.changed")).resolves.toEqual(
      [],
    );
    await expect(getAuditRows(org.orgId, "user.revoked")).resolves.toEqual([]);
  });

  it("dua perubahan bersamaan tidak menghabiskan Super Admin aktif kelompok", async () => {
    const org = await registerOrg("paralel");
    const { bapak } = await getGroups(org.orgId);
    const superAdminRole = await getRoleByName(org.orgId, bapak.id, "Super Admin");
    const bendahara = await getRoleByName(org.orgId, bapak.id, "Bendahara");
    const secondAdmin = await createUser(
      org.orgId,
      bapak.id,
      superAdminRole.id,
      `admin-kedua-${suffix}`,
      "Admin Kedua",
    );
    mocks.jar.set(SESSION_COOKIE_NAME, org.sessionToken);

    const results = await Promise.all([
      disableGroupAccountAction({ userId: secondAdmin.id }),
      changeGroupAccountRoleAction({
        userId: org.adminUserId,
        roleId: bendahara.id,
      }),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const failed = results.find((result) => !result.ok);
    expect(failed).toMatchObject({ ok: false, code: "LAST_SUPER_ADMIN" });

    const activeAdmins = await db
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
        groupScoped(org.orgId, bapak.id).where(
          users,
          eq(users.status, "active"),
          eq(roles.isDefaultAdmin, true),
        ),
      );
    expect(activeAdmins.length).toBeGreaterThanOrEqual(1);
  });

  it("penonaktifan dua Super Admin bersamaan menyisakan satu Super Admin aktif", async () => {
    const org = await registerOrg("paralel-revoke");
    const { bapak } = await getGroups(org.orgId);
    const superAdminRole = await getRoleByName(org.orgId, bapak.id, "Super Admin");
    const secondAdmin = await createUser(
      org.orgId,
      bapak.id,
      superAdminRole.id,
      `admin-revoke-${suffix}`,
      "Admin Revoke Kedua",
    );
    const results = await Promise.all([
      disableGroupAccountAction({ userId: org.adminUserId }),
      disableGroupAccountAction({ userId: secondAdmin.id }),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const failed = results.find((result) => !result.ok);
    expect(failed).toMatchObject({ ok: false });

    const rows = await db
      .select({ status: users.status })
      .from(users)
      .where(eq(users.orgId, org.orgId));
    const active = rows.filter((row) => row.status === "active");
    expect(active.length).toBeGreaterThanOrEqual(1);
    const activeAdmins = await db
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
        groupScoped(org.orgId, bapak.id).where(
          users,
          eq(users.status, "active"),
          eq(roles.isDefaultAdmin, true),
        ),
      );
    expect(activeAdmins).toHaveLength(1);
  });
});
