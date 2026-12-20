import { z } from "zod";
import {
  permissionActions,
  permissionModules,
  supportedActionsForModule,
} from "@/lib/permissions";

// Aturan kata sandi hanya panjang; tidak ada syarat komposisi karakter.
export const passwordSchema = z
  .string()
  .min(8, "Kata sandi minimal 8 karakter.")
  .max(128, "Kata sandi maksimal 128 karakter.");

export const USERNAME_MAX_LENGTH = 30;
export const usernamePattern = /^[a-z0-9._-]+$/;

export function normalizeUsername(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim().toLowerCase();

  if (
    normalized.length === 0 ||
    normalized.length > USERNAME_MAX_LENGTH ||
    !usernamePattern.test(normalized)
  ) {
    return null;
  }

  return normalized;
}

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Username wajib diisi.")
  .max(
    USERNAME_MAX_LENGTH,
    `Username maksimal ${USERNAME_MAX_LENGTH} karakter.`,
  )
  .regex(
    usernamePattern,
    "Username hanya boleh berisi huruf, angka, titik, garis bawah, atau strip.",
  );

export const firstGroupAdminSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama admin wajib diisi.")
    .max(120, "Nama admin terlalu panjang."),
  username: usernameSchema,
  password: passwordSchema,
});

export type FirstGroupAdminInput = z.infer<typeof firstGroupAdminSchema>;

export const createGroupAccountSchema = z.object({
  name: z
    .string({ error: "Nama wajib diisi." })
    .trim()
    .min(1, "Nama wajib diisi.")
    .max(120, "Nama terlalu panjang."),
  username: usernameSchema,
  roleId: z.uuid({ error: "Peran tidak valid." }),
  password: passwordSchema,
});

export type CreateGroupAccountInput = z.infer<typeof createGroupAccountSchema>;

export const changeGroupAccountRoleSchema = z.object({
  userId: z.uuid({ error: "Akun tidak ditemukan." }),
  roleId: z.uuid({ error: "Peran tidak valid." }),
});

export type ChangeGroupAccountRoleInput = z.infer<
  typeof changeGroupAccountRoleSchema
>;

export const disableGroupAccountSchema = z.object({
  userId: z.uuid({ error: "Akun tidak ditemukan." }),
});

export type DisableGroupAccountInput = z.infer<
  typeof disableGroupAccountSchema
>;

export const updateGroupAccountUsernameSchema = z.object({
  userId: z.uuid({ error: "Akun tidak ditemukan." }),
  username: usernameSchema,
});

export type UpdateGroupAccountUsernameInput = z.infer<
  typeof updateGroupAccountUsernameSchema
>;

export const resetGroupAccountPasswordSchema = z.object({
  userId: z.uuid({ error: "Akun tidak ditemukan." }),
  password: passwordSchema,
});

export type ResetGroupAccountPasswordInput = z.infer<
  typeof resetGroupAccountPasswordSchema
>;

export const loginSchema = z.object({
  username: usernameSchema,
  password: z
    .string()
    .min(1, "Kata sandi wajib diisi.")
    .max(128, "Kata sandi maksimal 128 karakter."),
});

export type LoginInput = z.infer<typeof loginSchema>;

const roleNameSchema = z
  .string({ error: "Nama peran wajib diisi." })
  .trim()
  .min(1, "Nama peran wajib diisi.")
  .max(60, "Nama peran maksimal 60 karakter.");

const roleDescriptionSchema = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() === "" ? undefined : value,
  z
    .string({ error: "Deskripsi harus berupa teks." })
    .trim()
    .max(200, "Deskripsi maksimal 200 karakter.")
    .optional(),
);

export const rolePermissionSchema = z
  .object({
    module: z.enum(permissionModules, { error: "Modul izin tidak valid." }),
    action: z.enum(permissionActions, { error: "Aksi izin tidak valid." }),
  })
  .superRefine((permission, ctx) => {
    if (!supportedActionsForModule(permission.module).includes(permission.action)) {
      ctx.addIssue({
        code: "custom",
        path: ["action"],
        message: "Aksi izin tidak tersedia untuk modul ini.",
      });
    }
  });

export type RolePermissionInput = z.infer<typeof rolePermissionSchema>;

const rolePermissionListSchema = z
  .array(rolePermissionSchema, { error: "Daftar izin tidak valid." })
  .max(100, "Daftar izin terlalu banyak.")
  .transform((permissions) => {
    const unique = new Map<string, RolePermissionInput>();

    for (const permission of permissions) {
      unique.set(`${permission.module}.${permission.action}`, permission);
    }

    return [...unique.values()];
  });

export const createGroupRoleSchema = z
  .object({
    name: roleNameSchema,
    description: roleDescriptionSchema,
    permissions: rolePermissionListSchema.default([]),
  })
  .strict();

export type CreateGroupRoleInput = z.infer<typeof createGroupRoleSchema>;

export const updateGroupRoleSchema = z
  .object({
    roleId: z.uuid({ error: "Peran tidak valid." }),
    name: roleNameSchema,
    description: roleDescriptionSchema,
    permissions: rolePermissionListSchema,
  })
  .strict();

export type UpdateGroupRoleInput = z.infer<typeof updateGroupRoleSchema>;

export const archiveGroupRoleSchema = z
  .object({
    roleId: z.uuid({ error: "Peran tidak valid." }),
    reason: z.preprocess(
      (value) =>
        typeof value === "string" && value.trim() === "" ? undefined : value,
      z
        .string({ error: "Alasan harus berupa teks." })
        .trim()
        .max(300, "Alasan maksimal 300 karakter.")
        .optional(),
    ),
  })
  .strict();

export type ArchiveGroupRoleInput = z.infer<typeof archiveGroupRoleSchema>;
