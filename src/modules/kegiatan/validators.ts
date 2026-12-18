import { z } from "zod";

const requiredText = (message: string, max: number, maxMessage: string) =>
  z
    .string({ error: message })
    .trim()
    .min(1, message)
    .max(max, maxMessage);

export const activityStatusFilters = [
  "all",
  "draft",
  "published",
  "archived",
] as const;

export type ActivityStatusFilter = (typeof activityStatusFilters)[number];

const dateTimeSchema = (message: string) =>
  z.iso.datetime({ offset: true, error: message });

const activityFieldsSchema = z.object({
  title: requiredText(
    "Judul kegiatan wajib diisi.",
    160,
    "Judul kegiatan maksimal 160 karakter.",
  ),
  description: requiredText(
    "Deskripsi kegiatan wajib diisi.",
    2000,
    "Deskripsi kegiatan maksimal 2000 karakter.",
  ),
  location: requiredText(
    "Lokasi kegiatan wajib diisi.",
    300,
    "Lokasi kegiatan maksimal 300 karakter.",
  ),
  startsAt: dateTimeSchema("Waktu mulai tidak valid."),
  endsAt: dateTimeSchema("Waktu selesai tidak valid."),
});

type ScheduleFields = { startsAt: string; endsAt: string };

function validateSchedule(data: ScheduleFields, ctx: z.RefinementCtx) {
  if (new Date(data.endsAt).getTime() < new Date(data.startsAt).getTime()) {
    ctx.addIssue({
      code: "custom",
      path: ["endsAt"],
      message: "Waktu selesai tidak boleh sebelum waktu mulai.",
    });
  }
}

function withParsedSchedule<
  T extends { title: string; description: string; location: string; startsAt: string; endsAt: string },
>(data: T) {
  return {
    ...data,
    startsAt: new Date(data.startsAt),
    endsAt: new Date(data.endsAt),
  };
}

export const activityFormSchema = activityFieldsSchema
  .superRefine(validateSchedule)
  .transform(withParsedSchedule);

export const updateActivitySchema = activityFieldsSchema
  .extend({
    id: z.uuid({ error: "Kegiatan tidak ditemukan." }),
  })
  .superRefine(validateSchedule)
  .transform(withParsedSchedule);

export const activityIdSchema = z.object({
  id: z.uuid({ error: "Kegiatan tidak ditemukan." }),
});

export const archiveActivitySchema = activityIdSchema.extend({
  reason: requiredText(
    "Alasan arsip wajib diisi.",
    500,
    "Alasan arsip maksimal 500 karakter.",
  ),
});

export const activityListSchema = z.object({
  status: z
    .enum(activityStatusFilters, { error: "Status kegiatan tidak valid." })
    .default("all"),
  search: z
    .string({ error: "Kata kunci harus berupa teks." })
    .trim()
    .default(""),
});

export const upcomingActivitiesSchema = z.object({});
