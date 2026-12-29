import { pageSchema } from "@/lib/pagination";
import { z } from "zod";

const requiredText = (message: string) => z.string({ error: message }).trim().min(1, message);

const ageMessage = "Umur harus berupa bilangan bulat mulai dari 0.";
const age = z.preprocess(
  (value) => typeof value === "string" && /^\d+$/.test(value.trim())
    ? Number(value.trim())
    : value,
  z.int({ error: ageMessage }).min(0, ageMessage)
    .max(2_147_483_647, "Umur melebihi batas yang dapat disimpan."),
);

export const residentFormSchema = z.object({
  name: requiredText("Nama wajib diisi."),
  age,
  address: z.string({ error: "Alamat harus berupa teks." }).trim()
    .nullish().transform((value) => value || null),
});

export const residentIdSchema = z.object({
  id: z.uuid({ error: "Data warga tidak ditemukan." }),
});

export const updateResidentSchema = residentFormSchema.extend(residentIdSchema.shape);

export const archiveResidentSchema = residentIdSchema.extend({
  reason: requiredText("Alasan arsip wajib diisi."),
});

export const residentListSchema = z.object({
  page: pageSchema,
  status: z.enum(["active", "archived"], { error: "Status warga tidak valid." }).default("active"),
  search: z.string({ error: "Kata kunci harus berupa teks." }).trim().default(""),
});

export const residentSummarySchema = z.object({});
