import { describe, expect, it } from "vitest";
import { getDefaultRoles } from "./default-roles";

const allActions = ["lihat", "tambah", "ubah", "arsip", "publikasi", "ekspor"];
const withoutExport = ["lihat", "tambah", "ubah", "arsip", "publikasi"];

const expectedRoles = [
  {
    name: "Super Admin",
    isDefaultAdmin: true,
    modules: {
      warga: [...allActions, "lihatSensitif"],
      keuangan: allActions,
      kegiatan: allActions,
      dokumentasi: allActions,
      struktur: allActions,
      pengaturan: [...allActions, "kelolaKredensial"],
    },
  },
  {
    name: "Sekretaris",
    isDefaultAdmin: false,
    modules: {
      warga: ["lihat", "tambah", "ubah", "arsip", "ekspor", "lihatSensitif"],
      keuangan: ["lihat"],
      kegiatan: withoutExport,
      dokumentasi: withoutExport,
      struktur: withoutExport,
      pengaturan: ["lihat", "ubah"],
    },
  },
  {
    name: "Bendahara",
    isDefaultAdmin: false,
    modules: {
      warga: ["lihat"],
      keuangan: allActions,
      kegiatan: ["lihat"],
      dokumentasi: ["lihat"],
      struktur: ["lihat"],
      pengaturan: [],
    },
  },
  {
    name: "Seksi Kegiatan",
    isDefaultAdmin: false,
    modules: {
      warga: ["lihat"],
      keuangan: ["lihat"],
      kegiatan: withoutExport,
      dokumentasi: withoutExport,
      struktur: ["lihat"],
      pengaturan: [],
    },
  },
  {
    name: "Ketua",
    isDefaultAdmin: false,
    modules: {
      warga: ["lihat", "ekspor", "lihatSensitif"],
      keuangan: ["lihat", "ekspor"],
      kegiatan: ["lihat", "publikasi", "ekspor"],
      dokumentasi: ["lihat", "publikasi", "ekspor"],
      struktur: ["lihat", "publikasi", "ekspor"],
      pengaturan: ["lihat"],
    },
  },
];

describe("peran bawaan", () => {
  it("mengembalikan tepat lima peran", () => {
    expect(getDefaultRoles().map(({ name }) => name).sort()).toEqual(
      expectedRoles.map(({ name }) => name).sort(),
    );
  });

  it("hanya menandai Super Admin sebagai admin bawaan", () => {
    const defaultAdmins = getDefaultRoles().filter(({ isDefaultAdmin }) => isDefaultAdmin);

    expect(defaultAdmins.map(({ name }) => name)).toEqual(["Super Admin"]);
  });

  it.each(expectedRoles)("memenuhi seluruh matriks izin $name", (expected) => {
    const role = getDefaultRoles().find(({ name }) => name === expected.name);
    const expectedPermissions = Object.entries(expected.modules).flatMap(
      ([module, actions]) => actions.map((action) => `${module}.${action}`),
    );

    expect(role?.isDefaultAdmin).toBe(expected.isDefaultAdmin);
    expect(role?.permissions.map(({ module, action }) => `${module}.${action}`).sort())
      .toEqual(expectedPermissions.sort());
  });
});
