import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setDatabaseForTests } from "@/db";
import {
  createDatabase,
  type Database,
  type DatabaseConnection,
} from "@/db/client";
import { getDefaultRoles } from "@/modules/auth/default-roles";
import { groups, organizations, rolePermissions, roles } from "@/modules/auth/schema";
import { requireTestDatabase } from "@/test/db";
import {
  can,
  getSessionPermissions,
  loadPermissions,
  permissionActions,
  permissionModules,
  standardPermissionActions,
  supportedActionsForModule,
  type Permissions,
} from "./permissions";
import type { Session } from "./session";

type DefaultRole = ReturnType<typeof getDefaultRoles>[number];

function toPermissions(role: DefaultRole): Permissions {
  const modules: Permissions["modules"] = {};

  for (const permission of role.permissions) {
    const actions = modules[permission.module] ?? new Set();
    actions.add(permission.action);
    modules[permission.module] = actions;
  }

  return { isDefaultAdmin: role.isDefaultAdmin, modules };
}

function permissionsForRole(name: string): Permissions {
  const role = getDefaultRoles().find((item) => item.name === name);

  if (!role) {
    throw new Error(`Peran ${name} tidak ditemukan.`);
  }

  return toPermissions(role);
}

describe("can", () => {
  it("membatasi izin khusus pada modul yang sesuai", () => {
    expect(supportedActionsForModule("warga")).toContain("lihatSensitif");
    expect(supportedActionsForModule("warga")).not.toContain("kelolaKredensial");
    expect(supportedActionsForModule("pengaturan")).toContain("kelolaKredensial");
    expect(supportedActionsForModule("pengaturan")).not.toContain("lihatSensitif");
    expect(supportedActionsForModule("keuangan")).not.toContain("kelolaKredensial");
  });

  it("Super Admin lolos semua kombinasi modul dan aksi", () => {
    const permissions = permissionsForRole("Super Admin");

    for (const moduleName of permissionModules) {
      for (const action of permissionActions) {
        expect(can(permissions, moduleName, action)).toBe(true);
      }
    }
  });

  it("Ketua tidak bisa tambah, ubah, atau arsip", () => {
    const permissions = permissionsForRole("Ketua");

    for (const moduleName of permissionModules) {
      for (const action of ["tambah", "ubah", "arsip"] as const) {
        expect(can(permissions, moduleName, action)).toBe(false);
      }
    }

    expect(can(permissions, "warga", "lihat")).toBe(true);
    expect(can(permissions, "warga", "ekspor")).toBe(true);
    expect(can(permissions, "warga", "lihatSensitif")).toBe(true);
  });

  it("Bendahara hanya memiliki akses penuh di keuangan", () => {
    const permissions = permissionsForRole("Bendahara");

    for (const action of standardPermissionActions) {
      expect(can(permissions, "keuangan", action)).toBe(true);
    }

    expect(can(permissions, "warga", "tambah")).toBe(false);
    expect(can(permissions, "kegiatan", "tambah")).toBe(false);
    expect(can(permissions, "kegiatan", "lihat")).toBe(true);
  });

  it("Sekretaris bisa melihat data sensitif warga", () => {
    const permissions = permissionsForRole("Sekretaris");

    expect(can(permissions, "warga", "lihatSensitif")).toBe(true);
    expect(can(permissions, "warga", "tambah")).toBe(true);
    expect(can(permissions, "warga", "publikasi")).toBe(false);
  });

  it("Seksi Kegiatan tidak bisa mengubah keuangan", () => {
    const permissions = permissionsForRole("Seksi Kegiatan");

    for (const action of [
      "tambah",
      "ubah",
      "arsip",
      "publikasi",
      "ekspor",
    ] as const) {
      expect(can(permissions, "keuangan", action)).toBe(false);
    }

    expect(can(permissions, "keuangan", "lihat")).toBe(true);
    expect(can(permissions, "kegiatan", "tambah")).toBe(true);
  });
});

const testDatabaseUrl = requireTestDatabase();
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

describeWithDatabase("loadPermissions", () => {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
  let connection: DatabaseConnection;
  let db: Database;
  let orgAId: string;
  let orgBId: string;
  let groupAId: string;
  let otherGroupId: string;
  let roleAId: string;
  let roleBId: string;
  let otherGroupRoleId: string;
  let archivedRoleId: string;

  beforeAll(async () => {
    connection = createDatabase(testDatabaseUrl as string);
    setDatabaseForTests(connection);
    db = connection.db;

    const [orgA, orgB] = await db
      .insert(organizations)
      .values([
        { name: `RT Perm A ${suffix}`, slug: `perm-a-${suffix}`, rt: "001", rw: "001" },
        { name: `RT Perm B ${suffix}`, slug: `perm-b-${suffix}`, rt: "002", rw: "002" },
      ])
      .returning({ id: organizations.id });
    orgAId = orgA.id;
    orgBId = orgB.id;
    const [groupA, groupB, groupIbu] = await db.insert(groups).values([
      { orgId: orgAId, type: "bapak", name: "Bapak-bapak" },
      { orgId: orgBId, type: "bapak", name: "Bapak-bapak" },
      { orgId: orgAId, type: "ibu", name: "Ibu-ibu" },
    ]).returning({ id: groups.id });

    groupAId = groupA.id;
    otherGroupId = groupIbu.id;

    const [roleA, roleB, archived, otherGroupRole] = await db
      .insert(roles)
      .values([
        { orgId: orgAId, groupId: groupA.id, name: `Peran A ${suffix}` },
        { orgId: orgBId, groupId: groupB.id, name: `Peran B ${suffix}` },
        { orgId: orgAId, groupId: groupA.id, name: `Peran Arsip ${suffix}`, archivedAt: new Date() },
        { orgId: orgAId, groupId: groupIbu.id, name: "Super Admin", isDefaultAdmin: true },
      ])
      .returning({ id: roles.id });
    roleAId = roleA.id;
    roleBId = roleB.id;
    archivedRoleId = archived.id;
    otherGroupRoleId = otherGroupRole.id;

    await db.insert(rolePermissions).values([
      { orgId: orgAId, groupId: groupA.id, roleId: roleAId, module: "warga", action: "lihat" },
      { orgId: orgBId, groupId: groupB.id, roleId: roleBId, module: "warga", action: "tambah" },
      { orgId: orgAId, groupId: groupA.id, roleId: archivedRoleId, module: "warga", action: "lihat" },
    ]);
  });

  afterAll(async () => {
    await db.delete(rolePermissions).where(eq(rolePermissions.orgId, orgAId));
    await db.delete(rolePermissions).where(eq(rolePermissions.orgId, orgBId));
    await db.delete(roles).where(eq(roles.orgId, orgAId));
    await db.delete(roles).where(eq(roles.orgId, orgBId));
    await db.delete(groups).where(eq(groups.orgId, orgAId));
    await db.delete(groups).where(eq(groups.orgId, orgBId));
    await db.delete(organizations).where(eq(organizations.id, orgAId));
    await db.delete(organizations).where(eq(organizations.id, orgBId));
    setDatabaseForTests(undefined);
    await connection.pool.end();
  });

  it("mengembalikan izin kosong untuk peran diarsipkan atau milik organisasi lain", async () => {
    await expect(loadPermissions(orgAId, groupAId, archivedRoleId)).resolves.toEqual({
      isDefaultAdmin: false,
      modules: {},
    });

    await expect(loadPermissions(orgAId, groupAId, roleBId)).resolves.toEqual({
      isDefaultAdmin: false,
      modules: {},
    });

    const otherGroup = await loadPermissions(orgAId, groupAId, otherGroupRoleId);
    expect(can(otherGroup, "warga", "lihat")).toBe(false);

    const own = await loadPermissions(orgAId, groupAId, roleAId);
    expect(own.isDefaultAdmin).toBe(false);
    expect(own.modules.warga?.has("lihat")).toBe(true);
  });

  it("membatasi izin sesi berdasarkan organisasi, kelompok, dan peran", async () => {
    const session: Session = {
      sessionId: "sesi-uji",
      user: {
        id: "pengguna-uji",
        orgId: orgAId,
        groupId: groupAId,
        roleId: roleAId,
        username: "uji",
        name: "Pengguna Uji",
        mustChangePassword: false,
      },
    };
    const emptyPermissions = { isDefaultAdmin: false, modules: {} };

    await expect(getSessionPermissions(session)).resolves.toEqual({
      isDefaultAdmin: false,
      modules: { warga: new Set(["lihat"]) },
    });

    for (const user of [
      { ...session.user, orgId: orgBId },
      { ...session.user, groupId: otherGroupId },
      { ...session.user, roleId: archivedRoleId },
    ]) {
      await expect(getSessionPermissions({ ...session, user })).resolves.toEqual(
        emptyPermissions,
      );
    }

    await db
      .update(roles)
      .set({ archivedAt: new Date() })
      .where(eq(roles.id, roleAId));
    try {
      await expect(getSessionPermissions(session)).resolves.toEqual(emptyPermissions);
    } finally {
      await db
        .update(roles)
        .set({ archivedAt: null })
        .where(eq(roles.id, roleAId));
    }
  });
});
