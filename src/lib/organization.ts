import { z } from "zod";

export function optionalTrimmedText(max: number, message: string) {
  return z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .transform((value) => (value === "" ? undefined : value));
}

/**
 * Validator identitas organisasi yang dipakai bersama oleh pendaftaran RT
 * dan pengaturan Profil RT.
 */
export const organizationIdentitySchema = z.object({
  orgName: z
    .string()
    .trim()
    .min(1, "Nama RT/RW wajib diisi.")
    .max(120, "Nama RT/RW terlalu panjang."),
  rt: z
    .string()
    .trim()
    .min(1, "Nomor RT wajib diisi.")
    .max(10, "Nomor RT terlalu panjang."),
  rw: z
    .string()
    .trim()
    .min(1, "Nomor RW wajib diisi.")
    .max(10, "Nomor RW terlalu panjang."),
  kelurahan: optionalTrimmedText(120, "Nama kelurahan terlalu panjang."),
  kecamatan: optionalTrimmedText(120, "Nama kecamatan terlalu panjang."),
  kota: optionalTrimmedText(120, "Nama kota terlalu panjang."),
});

export type OrganizationIdentityInput = z.input<
  typeof organizationIdentitySchema
>;
