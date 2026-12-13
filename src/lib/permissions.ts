export const permissionModules = [
  "warga",
  "keuangan",
  "kegiatan",
  "dokumentasi",
  "struktur",
  "pengaturan",
] as const;

export const standardPermissionActions = [
  "lihat",
  "tambah",
  "ubah",
  "arsip",
  "publikasi",
  "ekspor",
] as const;

export const sensitiveResidentAction = "lihatSensitif";

export const permissionActions = [
  ...standardPermissionActions,
  sensitiveResidentAction,
] as const;

export type PermissionModule = (typeof permissionModules)[number];
export type PermissionAction = (typeof permissionActions)[number];
export type StandardPermissionAction = (typeof standardPermissionActions)[number];

export type Permission =
  | { module: "warga"; action: PermissionAction }
  | { module: Exclude<PermissionModule, "warga">; action: StandardPermissionAction };
