import { z } from "zod";

// Aturan kata sandi hanya panjang; tidak ada syarat komposisi karakter.
export const passwordSchema = z
  .string()
  .min(8, "Kata sandi minimal 8 karakter.")
  .max(128, "Kata sandi maksimal 128 karakter.");

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Username wajib diisi.")
  .max(64, "Username terlalu panjang.");

export const loginSchema = z.object({
  username: usernameSchema,
  password: z
    .string()
    .min(1, "Kata sandi wajib diisi.")
    .max(128, "Kata sandi maksimal 128 karakter."),
});

export type LoginInput = z.infer<typeof loginSchema>;
