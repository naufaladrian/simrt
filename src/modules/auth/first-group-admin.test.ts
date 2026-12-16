import { randomUUID } from "node:crypto";
import { and, eq, inArray, ne } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setDatabaseForTests, type Database, type DatabaseConnection } from "@/db";
import { createDatabase } from "@/db/client";
import { groupScoped, scoped } from "@/lib/scope";
import { getSession, insertSession, SESSION_COOKIE_NAME } from "@/lib/session";
import { requireTestDatabase } from "@/test/db";
import {
  createFirstGroupAdminAction,
  loginAction,
} from "./actions";
import { getDefaultRoles } from "./default-roles";
import { hashPassword, verifyPassword } from "./password";
import { hashRateLimitKey } from "./rate-limit";
import { getFirstGroupAdminSetup } from "./queries";
import { registerOrganization } from "./register";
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
    headers: async () => new Headers(),
  };
});

vi.mock("next/headers", () => ({
  cookies: mocks.cookies,
  headers: mocks.headers,
}));

const testDatabaseUrl = requireTestDatabase();
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;
const PASSWORD = "KataSandi123";
const OTHER_PASSWORD = "KataSandi456";

type GroupRow = { id: string; type: "bapak" | "ibu"; name: string };

describeWithDatabase("admin pertama kelompok pasangan", () => {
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

  async function registerGroup(
    groupType: "bapak" | "ibu",
    label: string,
  ): Promise<{
    orgId: string;
    adminUserId: string;
    adminUsername: string;
    sessionToken: string;
  }> {
    const adminUsername = `first-${label}-${suffix}`;
    const result = await registerOrganization({
      orgName: `RT ${label} ${suffix}`,
      rt: "070",
      rw: "071",
      groupType,
      admin: {
        name: `Admin ${label}`,
        username: adminUsername,
        password: PASSWORD,
      },
    });

    if (!result.ok) {
      throw new Error(result.error);
    }

    createdOrgIds.push(result.data.orgId);
    mocks.jar.set(SESSION_COOKIE_NAME, result.data.sessionToken);

    return {
      orgId: result.data.orgId,
      adminUserId: result.data.adminUserId,
      adminUsername,
      sessionToken: result.data.sessionToken,
    };
  }

  async function requireCurrentSession() {
    const session = await getSession();

    if (!session) {
      throw new Error("Sesi uji tidak ditemukan.");
    }

    return session;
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

  async function getGroupAdmins(orgId: string, groupId: string) {
    return db
      .select({
        id: users.id,
        username: users.username,
        roleId: users.roleId,
        groupId: users.groupId,
        passwordHash: users.passwordHash,
        status: users.status,
        archivedAt: users.archivedAt,
      })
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
        groupScoped(orgId, groupId).where(users, eq(roles.isDefaultAdmin, true)),
      );
  }

  it("membuat admin Ibu-ibu dari sesi Bapak-bapak dan mempertahankan sesi pembuat", async () => {
    const org = await registerGroup("bapak", "bapak");
    const { bapak, ibu } = await getGroups(org.orgId);
    const username = `ibu-admin-${suffix}`;

    const result = await createFirstGroupAdminAction({
      name: "Admin Ibu",
      username: username.toUpperCase(),
      password: OTHER_PASSWORD,
    });

    expect(result).toEqual({
      ok: true,
      data: {
        userId: expect.any(String),
        groupId: ibu.id,
        groupType: "ibu",
        groupName: "Ibu-ibu",
        username,
      },
    });

    if (!result.ok) {
      throw new Error(result.error);
    }

    const admins = await getGroupAdmins(org.orgId, ibu.id);
    expect(admins).toHaveLength(1);
    expect(admins[0]).toMatchObject({
      id: result.data.userId,
      username,
      groupId: ibu.id,
      status: "active",
      archivedAt: null,
    });
    expect(admins[0].passwordHash).not.toBe(OTHER_PASSWORD);
    await expect(
      verifyPassword(admins[0].passwordHash, OTHER_PASSWORD),
    ).resolves.toBe(true);

    const logs = await db
      .select({
        action: auditLogs.action,
        entityId: auditLogs.entityId,
        metadata: auditLogs.metadata,
      })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.orgId, org.orgId),
          eq(auditLogs.action, "user.firstAdmin.created"),
          eq(auditLogs.entityId, result.data.userId),
        ),
      );
    expect(logs).toHaveLength(1);
    expect(logs[0].metadata).toEqual({
      groupId: ibu.id,
      groupType: "ibu",
    });
    expect(JSON.stringify(logs)).not.toContain(OTHER_PASSWORD);

    // Sesi pembuat tetap ada dan tetap berada di kelompok Bapak-bapak.
    await expect(getSession()).resolves.toMatchObject({
      user: { id: org.adminUserId, orgId: org.orgId, groupId: bapak.id },
    });

    // Form tidak lagi ditampilkan setelah kelompok tujuan punya Super Admin.
    await expect(
      getFirstGroupAdminSetup(await requireCurrentSession()),
    ).resolves.toEqual({
      isSuperAdmin: true,
      canCreate: false,
      targetGroupName: "Ibu-ibu",
    });

    const second = await createFirstGroupAdminAction({
      name: "Admin Ibu Kedua",
      username: `ibu-second-${suffix}`,
      password: OTHER_PASSWORD,
    });
    expect(second).toMatchObject({ ok: false, code: "GROUP_HAS_ADMIN" });
    await expect(getGroupAdmins(org.orgId, ibu.id)).resolves.toHaveLength(1);
  });

  it("membuat admin Bapak-bapak dari sesi Ibu-ibu", async () => {
    const org = await registerGroup("ibu", "ibu");
    const { bapak, ibu } = await getGroups(org.orgId);
    const username = `bapak-admin-${suffix}`;

    const result = await createFirstGroupAdminAction({
      name: "Admin Bapak",
      username,
      password: OTHER_PASSWORD,
    });

    expect(result).toMatchObject({
      ok: true,
      data: { groupId: bapak.id, groupType: "bapak", username },
    });
    await expect(getGroupAdmins(org.orgId, bapak.id)).resolves.toHaveLength(1);
    await expect(getGroupAdmins(org.orgId, ibu.id)).resolves.toHaveLength(1);
    await expect(getSession()).resolves.toMatchObject({
      user: { id: org.adminUserId, groupId: ibu.id },
    });
  });

  it("admin baru dapat masuk dan hanya melihat kelompok tujuannya", async () => {
    const org = await registerGroup("bapak", "login");
    const { ibu } = await getGroups(org.orgId);
    const username = `login-ibu-${suffix}`;
    const created = await createFirstGroupAdminAction({
      name: "Admin Login Ibu",
      username,
      password: OTHER_PASSWORD,
    });

    if (!created.ok) {
      throw new Error(created.error);
    }

    trackedRateLimitKeys.add(
      hashRateLimitKey(`login:pair:${username}:noip`),
    );
    trackedRateLimitKeys.add(hashRateLimitKey(`login:account:${username}`));

    await expect(
      loginAction({ username: username.toUpperCase(), password: OTHER_PASSWORD }),
    ).resolves.toEqual({ ok: true, data: { mustChangePassword: false } });

    await expect(getSession()).resolves.toMatchObject({
      user: {
        id: created.data.userId,
        orgId: org.orgId,
        groupId: ibu.id,
        username,
      },
    });

    const visibleUsers = await db
      .select({ id: users.id, groupId: users.groupId })
      .from(users)
      .where(groupScoped(org.orgId, ibu.id).where(users));
    expect(visibleUsers.map((row) => row.id)).toContain(created.data.userId);
    expect(visibleUsers.map((row) => row.id)).not.toContain(org.adminUserId);
    expect(visibleUsers.every((row) => row.groupId === ibu.id)).toBe(true);
  });

  it("menolak permintaan tanpa sesi", async () => {
    mocks.jar.clear();

    const result = await createFirstGroupAdminAction({
      name: "Tanpa Sesi",
      username: `tanpa-sesi-${suffix}`,
      password: PASSWORD,
    });

    expect(result).toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, `tanpa-sesi-${suffix}`));
    expect(rows).toHaveLength(0);
  });

  it("menolak input tidak valid tanpa membuat akun", async () => {
    const org = await registerGroup("bapak", "validasi");
    const { ibu } = await getGroups(org.orgId);

    const result = await createFirstGroupAdminAction({
      name: " ",
      username: `validasi-ibu-${suffix}`,
      password: "pendek",
    });

    if (result.ok) {
      throw new Error("Input tidak valid seharusnya ditolak.");
    }

    expect(result).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(result.fieldErrors?.name).toEqual(["Nama admin wajib diisi."]);
    expect(result.fieldErrors?.password).toEqual([
      "Kata sandi minimal 8 karakter.",
    ]);
    await expect(getGroupAdmins(org.orgId, ibu.id)).resolves.toHaveLength(0);
  });

  it("menolak pengguna selain Super Admin meski punya izin tambah pengaturan", async () => {
    const org = await registerGroup("bapak", "nonadmin");
    const { bapak, ibu } = await getGroups(org.orgId);
    const roleName = `Pengelola ${suffix}`;
    const [customRole] = await db
      .insert(roles)
      .values(
        groupScoped(org.orgId, bapak.id).values(roles, {
          name: roleName,
        }),
      )
      .returning({ id: roles.id });
    await db.insert(rolePermissions).values(
      groupScoped(org.orgId, bapak.id).values(rolePermissions, {
        roleId: customRole.id,
        module: "pengaturan" as const,
        action: "tambah" as const,
      }),
    );
    const [user] = await db
      .insert(users)
      .values(
        groupScoped(org.orgId, bapak.id).values(users, {
          roleId: customRole.id,
          username: `pengelola-${suffix}`,
          name: "Pengelola",
          passwordHash: await hashPassword(PASSWORD),
        }),
      )
      .returning({ id: users.id });
    const session = await insertSession(db, user.id, org.orgId);
    mocks.jar.set(SESSION_COOKIE_NAME, session.token);

    const result = await createFirstGroupAdminAction({
      name: "Admin Ibu",
      username: `nonadmin-ibu-${suffix}`,
      password: OTHER_PASSWORD,
    });

    expect(result).toMatchObject({ ok: false, code: "FORBIDDEN" });
    await expect(getGroupAdmins(org.orgId, ibu.id)).resolves.toHaveLength(0);

    // Izin pengaturan.tambah milik peran kustom tidak cukup untuk melihat form.
    await expect(
      getFirstGroupAdminSetup(await requireCurrentSession()),
    ).resolves.toEqual({
      isSuperAdmin: false,
      canCreate: false,
      targetGroupName: null,
    });
  });

  it("menolak username duplikat global setelah normalisasi", async () => {
    const org = await registerGroup("bapak", "duplikat");
    const { ibu } = await getGroups(org.orgId);

    const result = await createFirstGroupAdminAction({
      name: "Admin Duplikat",
      username: org.adminUsername.toUpperCase(),
      password: OTHER_PASSWORD,
    });

    expect(result).toMatchObject({ ok: false, code: "USERNAME_TAKEN" });
    await expect(getGroupAdmins(org.orgId, ibu.id)).resolves.toHaveLength(0);

    const logs = await db
      .select({ id: auditLogs.id })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.orgId, org.orgId),
          eq(auditLogs.action, "user.firstAdmin.created"),
        ),
      );
    expect(logs).toHaveLength(0);
  });

  it("menghitung admin nonaktif atau terarsip sebagai riwayat kelompok", async () => {
    const org = await registerGroup("bapak", "arsip");
    const { ibu } = await getGroups(org.orgId);
    const [adminRole] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(
        groupScoped(org.orgId, ibu.id).where(
          roles,
          eq(roles.name, "Super Admin"),
          eq(roles.isDefaultAdmin, true),
        ),
      );
    await db.insert(users).values(
      groupScoped(org.orgId, ibu.id).values(users, {
        roleId: adminRole.id,
        username: `arsip-ibu-${suffix}`,
        name: "Admin Ibu Lama",
        passwordHash: "hash-fiktif",
        status: "disabled" as const,
        archivedAt: new Date(),
      }),
    );

    const result = await createFirstGroupAdminAction({
      name: "Admin Ibu Baru",
      username: `baru-ibu-${suffix}`,
      password: OTHER_PASSWORD,
    });

    expect(result).toMatchObject({ ok: false, code: "GROUP_HAS_ADMIN" });
    await expect(getGroupAdmins(org.orgId, ibu.id)).resolves.toHaveLength(1);
  });

  it("dua permintaan bersamaan hanya menghasilkan satu admin pertama", async () => {
    const org = await registerGroup("bapak", "paralel");
    const { ibu } = await getGroups(org.orgId);

    const results = await Promise.all([
      createFirstGroupAdminAction({
        name: "Admin Paralel A",
        username: `paralel-a-${suffix}`,
        password: OTHER_PASSWORD,
      }),
      createFirstGroupAdminAction({
        name: "Admin Paralel B",
        username: `paralel-b-${suffix}`,
        password: PASSWORD,
      }),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toHaveLength(1);
    await expect(getGroupAdmins(org.orgId, ibu.id)).resolves.toHaveLength(1);
  });

  it("mengabaikan orgId, groupId, dan roleId dari klien", async () => {
    const orgA = await registerGroup("bapak", "isolasi-a");
    const groupsA = await getGroups(orgA.orgId);
    const orgB = await registerGroup("bapak", "isolasi-b");
    const groupsB = await getGroups(orgB.orgId);
    mocks.jar.set(SESSION_COOKIE_NAME, orgA.sessionToken);

    const username = `isolasi-ibu-${suffix}`;
    const result = await createFirstGroupAdminAction({
      name: "Admin Isolasi",
      username,
      password: OTHER_PASSWORD,
      // Nilai dari klien harus diabaikan seluruhnya.
      orgId: orgB.orgId,
      groupId: groupsB.ibu.id,
      roleId: groupsB.ibu.id,
    });

    expect(result).toMatchObject({
      ok: true,
      data: {
        groupId: groupsA.ibu.id,
        groupType: "ibu",
        groupName: "Ibu-ibu",
        username,
      },
    });

    const adminsA = await getGroupAdmins(orgA.orgId, groupsA.ibu.id);
    expect(adminsA).toHaveLength(1);
    expect(adminsA[0]).toMatchObject({ username, groupId: groupsA.ibu.id });

    // Organisasi lain tidak boleh menerima akun atau audit log apa pun.
    await expect(
      getGroupAdmins(orgB.orgId, groupsB.ibu.id),
    ).resolves.toHaveLength(0);
    const usersInB = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(eq(users.orgId, orgB.orgId), eq(users.username, username)),
      );
    expect(usersInB).toHaveLength(0);

    const adminLogsInB = await db
      .select({ id: auditLogs.id })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.orgId, orgB.orgId),
          eq(auditLogs.action, "user.firstAdmin.created"),
        ),
      );
    expect(adminLogsInB).toHaveLength(0);
  });

  it("membuat peran dan izin bawaan yang belum ada tanpa mengubah yang sudah dikustomisasi", async () => {
    const org = await registerGroup("bapak", "legacy");
    const { bapak, ibu } = await getGroups(org.orgId);
    const [customRole] = await db
      .insert(roles)
      .values(
        groupScoped(org.orgId, ibu.id).values(roles, {
          name: `Peran Kustom ${suffix}`,
        }),
      )
      .returning({ id: roles.id });
    await db.insert(rolePermissions).values(
      groupScoped(org.orgId, ibu.id).values(rolePermissions, {
        roleId: customRole.id,
        module: "warga" as const,
        action: "lihat" as const,
      }),
    );

    // RT lama: kelompok pasangan hanya punya peran kustom, peran bawaan belum ada.
    await db.delete(rolePermissions).where(
      and(
        eq(rolePermissions.orgId, org.orgId),
        eq(rolePermissions.groupId, ibu.id),
        ne(rolePermissions.roleId, customRole.id),
      ),
    );
    await db.delete(roles).where(
      and(
        eq(roles.orgId, org.orgId),
        eq(roles.groupId, ibu.id),
        ne(roles.id, customRole.id),
      ),
    );

    const bapakRolesBefore = await db
      .select({ id: roles.id })
      .from(roles)
      .where(groupScoped(org.orgId, bapak.id).where(roles));

    const result = await createFirstGroupAdminAction({
      name: "Admin Ibu Legacy",
      username: `legacy-ibu-${suffix}`,
      password: OTHER_PASSWORD,
    });

    expect(result).toMatchObject({ ok: true, data: { groupType: "ibu" } });

    const ibuRoles = await db
      .select({ id: roles.id, name: roles.name, isDefaultAdmin: roles.isDefaultAdmin })
      .from(roles)
      .where(groupScoped(org.orgId, ibu.id).where(roles));
    const expectedRoles = getDefaultRoles();
    expect(ibuRoles.map((role) => role.name).sort()).toEqual(
      [...expectedRoles.map((role) => role.name), `Peran Kustom ${suffix}`].sort(),
    );

    for (const expected of expectedRoles) {
      const role = ibuRoles.find((row) => row.name === expected.name);
      expect(role?.isDefaultAdmin).toBe(expected.isDefaultAdmin);
      const permissions = await db
        .select({ module: rolePermissions.module, action: rolePermissions.action })
        .from(rolePermissions)
        .where(
          groupScoped(org.orgId, ibu.id).where(
            rolePermissions,
            eq(rolePermissions.roleId, role?.id ?? ""),
          ),
        );
      expect(permissions).toHaveLength(expected.permissions.length);
      expect(permissions).toEqual(expect.arrayContaining(expected.permissions));
    }

    const customPermissions = await db
      .select({ id: rolePermissions.id })
      .from(rolePermissions)
      .where(eq(rolePermissions.roleId, customRole.id));
    expect(customPermissions).toHaveLength(1);

    const bapakRolesAfter = await db
      .select({ id: roles.id })
      .from(roles)
      .where(groupScoped(org.orgId, bapak.id).where(roles));
    expect(bapakRolesAfter).toEqual(bapakRolesBefore);
    await expect(getSession()).resolves.toMatchObject({
      user: { id: org.adminUserId, groupId: bapak.id },
    });
  });
});
