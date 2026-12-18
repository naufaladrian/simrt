import { z } from "zod";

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

export const loginSchema = z.object({
  username: usernameSchema,
  password: z
    .string()
    .min(1, "Kata sandi wajib diisi.")
    .max(128, "Kata sandi maksimal 128 karakter."),
});

export type LoginInput = z.infer<typeof loginSchema>;
