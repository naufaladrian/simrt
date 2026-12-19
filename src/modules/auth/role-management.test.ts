import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { setDatabaseForTests, type Database, type DatabaseConnection } from "@/db";
import { createDatabase } from "@/db/client";
import {
  auditLogs,
  cashCategories,
  cashTransactions,
  groups,
  organizations,
  rolePermissions,
  roles,
  sessions,
  users,
} from "@/db/schema";
import {
  cancelCashTransaction,
  createCashTransaction,
} from "@/modules/keuangan/actions";
import { getCashSummary, listTransactions } from "@/modules/keuangan/queries";
import { groupScoped, scoped } from "@/lib/scope";
import { getSession, insertSession, SESSION_COOKIE_NAME } from "@/lib/session";
import { requireTestDatabase } from "@/test/db";
import { createOrganizationFixture } from "@/test/organizations";
import {
  archiveGroupRoleAction,
  changeGroupAccountRoleAction,
  createGroupAccountAction,
  createGroupRoleAction,
  updateGroupRoleAction,
} from "./actions";
import { hashPassword } from "./password";
import { getGroupAccountManagement, getGroupRoleManagement } from "./queries";

const mocks = vi.hoisted(() => ({
  cookie: { value: "" },
  revalidatePath: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get(name: string) {
      return name === SESSION_COOKIE_NAME && mocks.cookie.value
        ? { name, value: mocks.cookie.value }
        : undefined;
    },
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const testDatabaseUrl = requireTestDatabase();
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;
const PASSWORD = "KataSandi123";
const OTHER_PASSWORD = "KataSandi456";

describeWithDatabase("pengelolaan peran dan izin kelompok", () => {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
  const createdOrgIds: string[] = [];
  let connection: DatabaseConnection;
  let db: Database;

  beforeAll(() => {
    connection = createDatabase(testDatabaseUrl as string);
    setDatabaseForTests(connection);
    db = connection.db;
  });

  beforeEach(() => {
    mocks.cookie.value = "";
    mocks.revalidatePath.mockClear();
  });

  afterAll(async () => {
    if (createdOrgIds.length > 0) {
      await db
        .delete(cashTransactions)
        .where(inArray(cashTransactions.orgId, createdOrgIds));
      await db
        .delete(cashCategories)
        .where(inArray(cashCategories.orgId, createdOrgIds));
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

    setDatabaseForTests(undefined);
    await connection.pool.end();
  });

  function useToken(token: string) {
    mocks.cookie.value = token;
  }

  async function registerOrg(label: string, groupType: "bapak" | "ibu" = "bapak") {
    const result = await createOrganizationFixture(db, {
      orgName: `RT Peran ${label} ${suffix}`,
      slug: `rt-peran-${label}-${suffix}`,
      rt: "090",
      rw: "091",
      groupType,
      admin: {
        name: `Admin ${label}`,
        username: `admin-peran-${label}-${suffix}`,
        password: PASSWORD,
      },
    });

    createdOrgIds.push(result.orgId);
    return result;
  }

  async function getGroups(orgId: string) {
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

  it("membuat peran Lihat Kas, memasang ke akun, menolak transaksi, dan mencabut izin pada permintaan berikutnya", async () => {
    const org = await registerOrg("lihat-kas");
    const { bapak, ibu } = await getGroups(org.orgId);
    useToken(org.sessionToken);

    const created = await createGroupRoleAction({
      name: "Lihat Kas",
      description: "Hanya melihat buku kas",
      permissions: [{ module: "keuangan", action: "lihat" }],
    });

    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error(created.error);
    const roleId = created.data.roleId;

    expect(created.data).toMatchObject({
      name: "Lihat Kas",
      description: "Hanya melihat buku kas",
      permissions: [{ module: "keuangan", action: "lihat" }],
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/pengaturan");

    const [roleRow] = await db
      .select({
        orgId: roles.orgId,
        groupId: roles.groupId,
        isDefaultAdmin: roles.isDefaultAdmin,
        archivedAt: roles.archivedAt,
      })
      .from(roles)
      .where(eq(roles.id, roleId));
    expect(roleRow).toEqual({
      orgId: org.orgId,
      groupId: bapak.id,
      isDefaultAdmin: false,
      archivedAt: null,
    });

    const permissionRows = await db
      .select({
        roleId: rolePermissions.roleId,
        module: rolePermissions.module,
        action: rolePermissions.action,
      })
      .from(rolePermissions)
      .where(eq(rolePermissions.roleId, roleId));
    expect(permissionRows).toEqual([
      { roleId, module: "keuangan", action: "lihat" },
    ]);

    const createdLogs = await getAuditRows(org.orgId, "role.created");
    expect(createdLogs).toHaveLength(1);
    expect(createdLogs[0]).toMatchObject({
      userId: org.adminUserId,
      module: "pengaturan",
      entityType: "role",
      entityId: roleId,
      metadata: {
        name: "Lihat Kas",
        permissionCount: 1,
        permissions: ["keuangan.lihat"],
      },
    });

    const adminSession = await getSession();
    if (!adminSession) throw new Error("Sesi admin uji tidak ditemukan.");
    const roleOverview = await getGroupRoleManagement(adminSession);
    expect(roleOverview?.groupName).toBe("Bapak-bapak");
    expect(
      roleOverview?.roles.find((role) => role.id === roleId),
    ).toMatchObject({
      name: "Lihat Kas",
      isDefault: false,
      archived: false,
      userCount: 0,
      permissions: [{ module: "keuangan", action: "lihat" }],
    });
    expect(roleOverview?.roles.map((role) => role.id)).not.toContain(
      (await getRoleByName(org.orgId, ibu.id, "Bendahara")).id,
    );

    // Peran bawaan tetap baca-saja tetapi izinnya tersedia untuk disalin.
    const bendaharaDefault = roleOverview?.roles.find(
      (role) => role.name === "Bendahara",
    );
    expect(bendaharaDefault).toMatchObject({ isDefault: true, archived: false });
    expect(bendaharaDefault?.permissions).toEqual(
      expect.arrayContaining([
        { module: "keuangan", action: "lihat" },
        { module: "keuangan", action: "tambah" },
      ]),
    );

    // Mengubah Super Admin terakhir ke peran khusus tetap ditolak.
    await expect(
      changeGroupAccountRoleAction({
        userId: org.adminUserId,
        roleId,
      }),
    ).resolves.toEqual({
      ok: false,
      error: "Kelompok harus memiliki minimal satu Super Admin aktif.",
      code: "LAST_SUPER_ADMIN",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(1);

    const username = `pemantau-kas-${suffix}`;
    const account = await createGroupAccountAction({
      name: "Pemantau Kas",
      username,
      roleId,
      password: OTHER_PASSWORD,
    });
    expect(account).toMatchObject({
      ok: true,
      data: { username, roleId, roleName: "Lihat Kas", groupId: bapak.id },
    });
    if (!account.ok) throw new Error(account.error);

    const accountOverview = await getGroupAccountManagement(adminSession);
    expect(accountOverview?.roles.map((role) => role.id)).toContain(roleId);

    const [category] = await db
      .insert(cashCategories)
      .values(
        groupScoped(org.orgId, bapak.id).values(cashCategories, {
          type: "income" as const,
          name: "Kas Uji",
        }),
      )
      .returning({ id: cashCategories.id });

    const userSession = await insertSession(db, account.data.userId, org.orgId);
    useToken(userSession.token);
    await expect(getSession()).resolves.toMatchObject({
      user: { id: account.data.userId, roleId, groupId: bapak.id },
    });

    await expect(listTransactions({ type: "income" })).resolves.toMatchObject({
      ok: true,
    });
    await expect(getCashSummary({})).resolves.toMatchObject({ ok: true });

    await expect(
      createCashTransaction({
        type: "income",
        categoryId: category.id,
        amount: 50_000,
        transactionDate: "2026-01-15",
        description: "Harus ditolak.",
      }),
    ).resolves.toMatchObject({ ok: false, code: "FORBIDDEN" });

    await expect(
      cancelCashTransaction({
        id: randomUUID(),
        reason: "Salah catat.",
      }),
    ).resolves.toMatchObject({ ok: false, code: "FORBIDDEN" });

    const transactions = await db
      .select({ id: cashTransactions.id })
      .from(cashTransactions)
      .where(eq(cashTransactions.orgId, org.orgId));
    expect(transactions).toHaveLength(0);

    // Cabut izin lihat kas saat sesi akun masih aktif.
    useToken(org.sessionToken);
    mocks.revalidatePath.mockClear();
    const updated = await updateGroupRoleAction({
      roleId,
      name: "Lihat Kas",
      description: "Hanya melihat buku kas",
      permissions: [],
    });
    expect(updated).toMatchObject({
      ok: true,
      data: {
        roleId,
        name: "Lihat Kas",
        previousName: "Lihat Kas",
        permissions: [],
      },
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/pengaturan");

    const remainingPermissions = await db
      .select({ id: rolePermissions.id })
      .from(rolePermissions)
      .where(eq(rolePermissions.roleId, roleId));
    expect(remainingPermissions).toHaveLength(0);
    expect(await getAuditRows(org.orgId, "role.updated")).toHaveLength(1);

    // Sesi yang sama tetap valid, tetapi permintaan server berikutnya ditolak.
    useToken(userSession.token);
    await expect(getSession()).resolves.toMatchObject({
      user: { id: account.data.userId, roleId },
    });
    await expect(listTransactions({ type: "income" })).resolves.toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
    await expect(getCashSummary({})).resolves.toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
  });

  it("mengizinkan ubah izin peran bawaan non-admin tetapi melindungi Super Admin", async () => {
    const org = await registerOrg("peran-bawaan");
    const { bapak } = await getGroups(org.orgId);
    const superAdmin = await getRoleByName(org.orgId, bapak.id, "Super Admin");
    const sekretaris = await getRoleByName(org.orgId, bapak.id, "Sekretaris");
    useToken(org.sessionToken);

    await expect(
      updateGroupRoleAction({
        roleId: superAdmin.id,
        name: "Super Admin",
        permissions: [{ module: "warga", action: "lihat" }],
      }),
    ).resolves.toMatchObject({
      ok: false,
      code: "PROTECTED_ROLE",
      error: "Peran Super Admin dilindungi dan tidak dapat diubah atau diarsipkan.",
    });

    await expect(
      archiveGroupRoleAction({ roleId: superAdmin.id }),
    ).resolves.toMatchObject({
      ok: false,
      code: "PROTECTED_ROLE",
    });

    await expect(
      updateGroupRoleAction({
        roleId: sekretaris.id,
        name: "Sekretaris Ubah",
        permissions: [{ module: "warga", action: "lihat" }],
      }),
    ).resolves.toMatchObject({
      ok: false,
      code: "DEFAULT_ROLE_NAME_LOCKED",
      error: "Nama peran bawaan tidak dapat diubah.",
    });

    await expect(
      archiveGroupRoleAction({ roleId: sekretaris.id }),
    ).resolves.toMatchObject({
      ok: false,
      code: "DEFAULT_ROLE_READONLY",
      error: "Peran bawaan tidak dapat diarsipkan.",
    });

    // Izin peran bawaan non-admin boleh diubah tanpa mengganti namanya.
    const updatedDefault = await updateGroupRoleAction({
      roleId: sekretaris.id,
      name: "Sekretaris",
      description: "Peran sekretaris yang disesuaikan",
      permissions: [{ module: "warga", action: "lihat" }],
    });
    expect(updatedDefault).toMatchObject({
      ok: true,
      data: {
        roleId: sekretaris.id,
        name: "Sekretaris",
        previousName: "Sekretaris",
        permissions: [{ module: "warga", action: "lihat" }],
      },
    });

    const [sekretarisRow] = await db
      .select({ name: roles.name, description: roles.description })
      .from(roles)
      .where(eq(roles.id, sekretaris.id));
    expect(sekretarisRow).toEqual({
      name: "Sekretaris",
      description: "Peran sekretaris yang disesuaikan",
    });

    const sekretarisPermissions = await db
      .select({
        module: rolePermissions.module,
        action: rolePermissions.action,
      })
      .from(rolePermissions)
      .where(eq(rolePermissions.roleId, sekretaris.id));
    expect(sekretarisPermissions).toEqual([
      { module: "warga", action: "lihat" },
    ]);

    const [superAdminRow] = await db
      .select({ name: roles.name, archivedAt: roles.archivedAt })
      .from(roles)
      .where(eq(roles.id, superAdmin.id));
    expect(superAdminRow).toEqual({ name: "Super Admin", archivedAt: null });

    // Upaya memberi status Super Admin pada peran khusus ditolak validasi.
    const createWithAdminFlag = await createGroupRoleAction({
      name: `Peran Palsu Admin ${suffix}`,
      description: "",
      permissions: [{ module: "warga", action: "lihat" }],
      isDefaultAdmin: true,
    });
    expect(createWithAdminFlag).toMatchObject({
      ok: false,
      code: "VALIDATION",
    });

    const created = await createGroupRoleAction({
      name: `Peran Khusus ${suffix}`,
      description: "",
      permissions: [{ module: "warga", action: "lihat" }],
    });
    if (!created.ok) throw new Error(created.error);

    await expect(
      updateGroupRoleAction({
        roleId: created.data.roleId,
        name: `Peran Khusus ${suffix}`,
        permissions: [{ module: "warga", action: "lihat" }],
        isDefaultAdmin: true,
      }),
    ).resolves.toMatchObject({ ok: false, code: "VALIDATION" });

    const [customRow] = await db
      .select({ isDefaultAdmin: roles.isDefaultAdmin })
      .from(roles)
      .where(eq(roles.id, created.data.roleId));
    expect(customRow.isDefaultAdmin).toBe(false);
  });

  it("menangani nama duplikat dan pasangan izin tidak valid dengan pesan yang jelas", async () => {
    const org = await registerOrg("validasi-peran");
    useToken(org.sessionToken);

    await expect(
      createGroupRoleAction({
        name: "Bendahara",
        description: "",
        permissions: [],
      }),
    ).resolves.toEqual({
      ok: false,
      error: "Nama peran sudah digunakan di kelompok ini.",
      code: "ROLE_NAME_TAKEN",
    });

    const first = await createGroupRoleAction({
      name: `Peran A ${suffix}`,
      description: "",
      permissions: [{ module: "warga", action: "lihat" }],
    });
    expect(first.ok).toBe(true);

    await expect(
      createGroupRoleAction({
        name: `Peran A ${suffix}`,
        description: "",
        permissions: [],
      }),
    ).resolves.toEqual({
      ok: false,
      error: "Nama peran sudah digunakan di kelompok ini.",
      code: "ROLE_NAME_TAKEN",
    });

    const second = await createGroupRoleAction({
      name: `Peran B ${suffix}`,
      description: "",
      permissions: [],
    });
    if (!second.ok) throw new Error(second.error);

    await expect(
      updateGroupRoleAction({
        roleId: second.data.roleId,
        name: `Peran A ${suffix}`,
        permissions: [],
      }),
    ).resolves.toEqual({
      ok: false,
      error: "Nama peran sudah digunakan di kelompok ini.",
      code: "ROLE_NAME_TAKEN",
    });

    await expect(
      createGroupRoleAction({
        name: `Peran Sensitif Salary ${suffix}`,
        description: "",
        permissions: [{ module: "keuangan", action: "lihatSensitif" }],
      }),
    ).resolves.toMatchObject({
      ok: false,
      code: "VALIDATION",
      fieldErrors: {
        "permissions.0.action": [
          "Izin lihat data sensitif hanya tersedia untuk modul Warga.",
        ],
      },
    });

    await expect(
      createGroupRoleAction({
        name: `Peran Modul Asing ${suffix}`,
        description: "",
        permissions: [{ module: "gudang", action: "lihat" }],
      }),
    ).resolves.toMatchObject({ ok: false, code: "VALIDATION" });

    await expect(
      createGroupRoleAction({
        name: `Peran Aksi Asing ${suffix}`,
        description: "",
        permissions: [{ module: "warga", action: "hapus" }],
      }),
    ).resolves.toMatchObject({ ok: false, code: "VALIDATION" });

    await expect(
      createGroupRoleAction({
        name: "Super Admin",
        description: "",
        permissions: [],
      }),
    ).resolves.toMatchObject({ ok: false, code: "ROLE_NAME_TAKEN" });

    const allRoleNames = await db
      .select({ name: roles.name })
      .from(roles)
      .where(eq(roles.orgId, org.orgId));
    expect(
      allRoleNames.some((role) => role.name === `Peran Sensitif Salary ${suffix}`),
    ).toBe(false);
  });

  it("menolak mengarsipkan peran yang masih dipakai dan peran arsip tidak dapat dipasang", async () => {
    const org = await registerOrg("arsip-peran");
    const { bapak } = await getGroups(org.orgId);
    useToken(org.sessionToken);

    const created = await createGroupRoleAction({
      name: `Peran Dipakai ${suffix}`,
      description: "",
      permissions: [{ module: "warga", action: "lihat" }],
    });
    if (!created.ok) throw new Error(created.error);
    const roleId = created.data.roleId;

    const account = await createGroupAccountAction({
      name: "Pemakai Peran",
      username: `pemakai-peran-${suffix}`,
      roleId,
      password: OTHER_PASSWORD,
    });
    if (!account.ok) throw new Error(account.error);

    await expect(
      archiveGroupRoleAction({ roleId, reason: "Tidak dipakai lagi." }),
    ).resolves.toEqual({
      ok: false,
      error:
        "Peran masih digunakan oleh akun pengurus dan tidak dapat diarsipkan.",
      code: "ROLE_IN_USE",
    });

    const bendahara = await getRoleByName(org.orgId, bapak.id, "Bendahara");
    await expect(
      changeGroupAccountRoleAction({
        userId: account.data.userId,
        roleId: bendahara.id,
      }),
    ).resolves.toMatchObject({ ok: true });

    const archived = await archiveGroupRoleAction({
      roleId,
      reason: "Tidak dipakai lagi.",
    });
    expect(archived).toMatchObject({
      ok: true,
      data: {
        roleId,
        name: `Peran Dipakai ${suffix}`,
        archiveReason: "Tidak dipakai lagi.",
      },
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/pengaturan");

    const adminSession = await getSession();
    if (!adminSession) throw new Error("Sesi admin uji tidak ditemukan.");
    const overview = await getGroupRoleManagement(adminSession);
    expect(
      overview?.roles.find((role) => role.id === roleId),
    ).toMatchObject({
      archived: true,
      archiveReason: "Tidak dipakai lagi.",
      isDefault: false,
    });

    await expect(
      createGroupAccountAction({
        name: "Akun Peran Arsip",
        username: `akun-arsip-${suffix}`,
        roleId,
        password: OTHER_PASSWORD,
      }),
    ).resolves.toMatchObject({ ok: false, code: "ROLE_NOT_FOUND" });

    await expect(
      changeGroupAccountRoleAction({
        userId: account.data.userId,
        roleId,
      }),
    ).resolves.toMatchObject({ ok: false, code: "ROLE_NOT_FOUND" });

    await expect(
      updateGroupRoleAction({
        roleId,
        name: `Peran Dipakai ${suffix}`,
        permissions: [],
      }),
    ).resolves.toMatchObject({ ok: false, code: "ROLE_ARCHIVED" });

    const logs = await getAuditRows(org.orgId, "role.archived");
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      entityId: roleId,
      metadata: {
        name: `Peran Dipakai ${suffix}`,
        archiveReason: "Tidak dipakai lagi.",
      },
    });
  });

  it("mengisolasi peran antarkelompok dan antar-RT serta menolak pengguna non-Super Admin", async () => {
    const orgA = await registerOrg("isolasi-a");
    const groupsA = await getGroups(orgA.orgId);
    const orgB = await registerOrg("isolasi-b");
    const groupsB = await getGroups(orgB.orgId);
    useToken(orgA.sessionToken);

    // Perubahan izin di Bapak tidak memengaruhi Ibu-ibu.
    const bendaharaIbuA = await getRoleByName(
      orgA.orgId,
      groupsA.ibu.id,
      "Bendahara",
    );
    const beforeIbuPermissions = await db
      .select({ module: rolePermissions.module, action: rolePermissions.action })
      .from(rolePermissions)
      .where(eq(rolePermissions.roleId, bendaharaIbuA.id))
      .orderBy(rolePermissions.module, rolePermissions.action);

    const created = await createGroupRoleAction({
      name: `Kas Bapak ${suffix}`,
      description: "",
      permissions: [{ module: "keuangan", action: "lihat" }],
    });
    if (!created.ok) throw new Error(created.error);
    const roleBapakId = created.data.roleId;

    await expect(
      updateGroupRoleAction({
        roleId: roleBapakId,
        name: `Kas Bapak ${suffix}`,
        permissions: [
          { module: "keuangan", action: "lihat" },
          { module: "keuangan", action: "tambah" },
        ],
      }),
    ).resolves.toMatchObject({ ok: true });

    const afterIbuPermissions = await db
      .select({ module: rolePermissions.module, action: rolePermissions.action })
      .from(rolePermissions)
      .where(eq(rolePermissions.roleId, bendaharaIbuA.id))
      .orderBy(rolePermissions.module, rolePermissions.action);
    expect(afterIbuPermissions).toEqual(beforeIbuPermissions);

    const ibuCustomRole = await db
      .insert(roles)
      .values(
        groupScoped(orgA.orgId, groupsA.ibu.id).values(roles, {
          name: `Kas Ibu ${suffix}`,
        }),
      )
      .returning({ id: roles.id });
    await expect(
      updateGroupRoleAction({
        roleId: ibuCustomRole[0].id,
        name: `Kas Ibu Diubah ${suffix}`,
        permissions: [{ module: "warga", action: "lihat" }],
      }),
    ).resolves.toMatchObject({ ok: false, code: "NOT_FOUND" });

    const otherGroupRole = await getRoleByName(
      orgA.orgId,
      groupsA.ibu.id,
      "Bendahara",
    );
    await expect(
      archiveGroupRoleAction({ roleId: otherGroupRole.id }),
    ).resolves.toMatchObject({ ok: false, code: "NOT_FOUND" });

    const roleB = await getRoleByName(orgB.orgId, groupsB.bapak.id, "Bendahara");
    await expect(
      updateGroupRoleAction({
        roleId: roleB.id,
        name: "Bendahara",
        permissions: [],
      }),
    ).resolves.toMatchObject({ ok: false, code: "NOT_FOUND" });
    await expect(
      archiveGroupRoleAction({ roleId: roleB.id }),
    ).resolves.toMatchObject({ ok: false, code: "NOT_FOUND" });

    const adminSession = await getSession();
    if (!adminSession) throw new Error("Sesi admin uji tidak ditemukan.");
    const overview = await getGroupRoleManagement(adminSession);
    expect(overview?.roles.map((role) => role.id)).toContain(roleBapakId);
    expect(overview?.roles.map((role) => role.id)).not.toContain(
      ibuCustomRole[0].id,
    );
    expect(overview?.roles.map((role) => role.id)).not.toContain(roleB.id);

    // Pengguna dengan izin pengaturan lengkap tetapi bukan Super Admin ditolak.
    const customRole = await db
      .insert(roles)
      .values(
        groupScoped(orgA.orgId, groupsA.bapak.id).values(roles, {
          name: `Pengelola Peran ${suffix}`,
        }),
      )
      .returning({ id: roles.id });
    await db.insert(rolePermissions).values(
      (["tambah", "ubah", "arsip"] as const).map((action) =>
        groupScoped(orgA.orgId, groupsA.bapak.id).values(rolePermissions, {
          roleId: customRole[0].id,
          module: "pengaturan" as const,
          action,
        }),
      ),
    );
    const nonAdmin = await createUser(
      orgA.orgId,
      groupsA.bapak.id,
      customRole[0].id,
      `pengelola-peran-${suffix}`,
      "Bukan Super Admin",
    );
    const nonAdminSession = await insertSession(db, nonAdmin.id, orgA.orgId);
    useToken(nonAdminSession.token);

    const forbiddenMessage =
      "Hanya Super Admin aktif yang dapat mengelola peran dan izin.";
    await expect(
      createGroupRoleAction({
        name: `Peran Ditolak ${suffix}`,
        description: "",
        permissions: [],
      }),
    ).resolves.toEqual({
      ok: false,
      error: forbiddenMessage,
      code: "FORBIDDEN",
    });
    await expect(
      updateGroupRoleAction({
        roleId: roleBapakId,
        name: `Kas Bapak ${suffix}`,
        permissions: [],
      }),
    ).resolves.toEqual({
      ok: false,
      error: forbiddenMessage,
      code: "FORBIDDEN",
    });
    await expect(
      archiveGroupRoleAction({ roleId: roleBapakId }),
    ).resolves.toEqual({
      ok: false,
      error: forbiddenMessage,
      code: "FORBIDDEN",
    });

    const deniedRole = await db
      .select({ id: roles.id })
      .from(roles)
      .where(
        groupScoped(orgA.orgId, groupsA.bapak.id).where(
          roles,
          eq(roles.name, `Peran Ditolak ${suffix}`),
        ),
      );
    expect(deniedRole).toHaveLength(0);
  });

  it("tidak membuat akun memakai peran arsip saat pengarsipan dan pemasangan bersamaan", async () => {
    const org = await registerOrg("paralel-peran");
    const { bapak } = await getGroups(org.orgId);
    useToken(org.sessionToken);

    const created = await createGroupRoleAction({
      name: `Peran Balapan ${suffix}`,
      description: "",
      permissions: [{ module: "warga", action: "lihat" }],
    });
    if (!created.ok) throw new Error(created.error);
    const roleId = created.data.roleId;

    const bendahara = await getRoleByName(org.orgId, bapak.id, "Bendahara");
    const account = await createUser(
      org.orgId,
      bapak.id,
      bendahara.id,
      `balapan-peran-${suffix}`,
      "Akun Balapan",
    );

    const results = await Promise.all([
      archiveGroupRoleAction({ roleId }),
      changeGroupAccountRoleAction({
        userId: account.id,
        roleId,
      }),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const failed = results.find((result) => !result.ok);
    expect(failed).toMatchObject({ ok: false });
    if (!failed || failed.ok) throw new Error("Salah satu aksi harus gagal.");
    expect(["ROLE_NOT_FOUND", "ROLE_IN_USE"]).toContain(failed.code);

    const [roleRow] = await db
      .select({ archivedAt: roles.archivedAt })
      .from(roles)
      .where(eq(roles.id, roleId));
    const [userRow] = await db
      .select({ roleId: users.roleId })
      .from(users)
      .where(eq(users.id, account.id));

    expect(roleRow.archivedAt !== null && userRow.roleId === roleId).toBe(false);
  });
});
