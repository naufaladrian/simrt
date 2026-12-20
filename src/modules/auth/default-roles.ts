import {
  permissionModules,
  sensitiveResidentAction,
  standardPermissionActions,
  type Permission,
} from "../../lib/permissions";

type DefaultRole = {
  name: string;
  isDefaultAdmin: boolean;
  permissions: Permission[];
};

const nonExportActions = standardPermissionActions.filter(
  (action) => action !== "ekspor",
);
const residentActions = [...standardPermissionActions, sensitiveResidentAction] as const;
const residentNonPublishActions = [
  ...standardPermissionActions.filter((action) => action !== "publikasi"),
  sensitiveResidentAction,
] as const;

export function getDefaultRoles(): DefaultRole[] {
  return [
    {
      name: "Super Admin",
      isDefaultAdmin: true,
      permissions: permissionModules.flatMap((module): Permission[] => {
        if (module === "warga") {
          return residentActions.map((action) => ({ module, action }));
        }
        if (module === "pengaturan") {
          return [...standardPermissionActions, "kelolaKredensial" as const].map(
            (action) => ({ module, action }),
          );
        }
        return standardPermissionActions.map((action) => ({ module, action }));
      }),
    },
    {
      name: "Sekretaris",
      isDefaultAdmin: false,
      permissions: [
        ...residentNonPublishActions.map((action) => ({ module: "warga" as const, action })),
        { module: "keuangan", action: "lihat" },
        ...nonExportActions.map((action) => ({ module: "kegiatan" as const, action })),
        ...nonExportActions.map((action) => ({ module: "dokumentasi" as const, action })),
        ...nonExportActions.map((action) => ({ module: "struktur" as const, action })),
        { module: "pengaturan", action: "lihat" },
        { module: "pengaturan", action: "ubah" },
      ],
    },
    {
      name: "Bendahara",
      isDefaultAdmin: false,
      permissions: [
        ...standardPermissionActions.map((action) => ({ module: "keuangan" as const, action })),
        { module: "warga", action: "lihat" },
        { module: "kegiatan", action: "lihat" },
        { module: "dokumentasi", action: "lihat" },
        { module: "struktur", action: "lihat" },
      ],
    },
    {
      name: "Seksi Kegiatan",
      isDefaultAdmin: false,
      permissions: [
        ...nonExportActions.map((action) => ({ module: "kegiatan" as const, action })),
        ...nonExportActions.map((action) => ({ module: "dokumentasi" as const, action })),
        { module: "warga", action: "lihat" },
        { module: "keuangan", action: "lihat" },
        { module: "struktur", action: "lihat" },
      ],
    },
    {
      name: "Ketua",
      isDefaultAdmin: false,
      permissions: [
        { module: "warga", action: "lihat" },
        { module: "warga", action: "ekspor" },
        { module: "warga", action: "lihatSensitif" },
        { module: "keuangan", action: "lihat" },
        { module: "keuangan", action: "ekspor" },
        { module: "kegiatan", action: "lihat" },
        { module: "kegiatan", action: "publikasi" },
        { module: "kegiatan", action: "ekspor" },
        { module: "dokumentasi", action: "lihat" },
        { module: "dokumentasi", action: "publikasi" },
        { module: "dokumentasi", action: "ekspor" },
        { module: "struktur", action: "lihat" },
        { module: "struktur", action: "publikasi" },
        { module: "struktur", action: "ekspor" },
        { module: "pengaturan", action: "lihat" },
      ],
    },
  ];
}

export function isDefaultRoleName(name: string): boolean {
  return getDefaultRoles().some((role) => role.name === name);
}
