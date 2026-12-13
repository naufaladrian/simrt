import { describe, expect, it } from "vitest";
import { getDefaultRoles } from "@/modules/auth/default-roles";
import {
  can,
  permissionActions,
  permissionModules,
  standardPermissionActions,
  type Permissions,
} from "./permissions";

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

function rolePermissions(name: string): Permissions {
  const role = getDefaultRoles().find((item) => item.name === name);

  if (!role) {
    throw new Error(`Peran ${name} tidak ditemukan.`);
  }

  return toPermissions(role);
}

describe("can", () => {
  it("Super Admin lolos semua kombinasi modul dan aksi", () => {
    const permissions = rolePermissions("Super Admin");

    for (const moduleName of permissionModules) {
      for (const action of permissionActions) {
        expect(can(permissions, moduleName, action)).toBe(true);
      }
    }
  });

  it("Ketua tidak bisa tambah, ubah, atau arsip", () => {
    const permissions = rolePermissions("Ketua");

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
    const permissions = rolePermissions("Bendahara");

    for (const action of standardPermissionActions) {
      expect(can(permissions, "keuangan", action)).toBe(true);
    }

    expect(can(permissions, "warga", "tambah")).toBe(false);
    expect(can(permissions, "kegiatan", "tambah")).toBe(false);
    expect(can(permissions, "kegiatan", "lihat")).toBe(true);
  });

  it("Sekretaris bisa melihat data sensitif warga", () => {
    const permissions = rolePermissions("Sekretaris");

    expect(can(permissions, "warga", "lihatSensitif")).toBe(true);
    expect(can(permissions, "warga", "tambah")).toBe(true);
    expect(can(permissions, "warga", "publikasi")).toBe(false);
  });

  it("Seksi Kegiatan tidak bisa mengubah keuangan", () => {
    const permissions = rolePermissions("Seksi Kegiatan");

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
