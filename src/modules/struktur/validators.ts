import { z } from "zod";

const requiredText = (message: string, max: number, maxMessage: string) =>
  z
    .string({ error: message })
    .trim()
    .min(1, message)
    .max(max, maxMessage);

const isoDate = (message: string) => z.iso.date({ error: message });

const optionalUuid = (message: string) =>
  z
    .preprocess(
      (value) => (value === "" || value === null ? null : value),
      z.uuid({ error: message }).nullable(),
    )
    .optional();

const nullableUuid = (message: string) =>
  z.preprocess(
    (value) => (value === "" || value === null ? null : value),
    z.uuid({ error: message }).nullable(),
  );

const optionalLayer = z.preprocess(
  (value) => {
    if (value === undefined) return undefined;
    if (value === null || value === "" || value === "auto") return null;
    if (typeof value === "number") return value;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed === "auto") return null;
      if (/^\d+$/.test(trimmed)) return Number(trimmed);
    }
    return value;
  },
  z
    .number({ error: "Layer tidak valid." })
    .int("Layer harus berupa angka bulat.")
    .min(1, "Layer minimal 1.")
    .max(99, "Layer maksimal 99.")
    .nullable(),
).optional();

const periodFieldsSchema = z.object({
  name: requiredText(
    "Nama periode wajib diisi.",
    120,
    "Nama periode maksimal 120 karakter.",
  ),
  startDate: isoDate("Tanggal mulai tidak valid."),
  endDate: isoDate("Tanggal selesai tidak valid."),
});

type PeriodDates = { startDate: string; endDate: string };

function validatePeriodDates(data: PeriodDates, ctx: z.RefinementCtx) {
  if (data.endDate < data.startDate) {
    ctx.addIssue({
      code: "custom",
      path: ["endDate"],
      message: "Tanggal selesai tidak boleh mendahului tanggal mulai.",
    });
  }
}

export const periodFormSchema = periodFieldsSchema.superRefine(validatePeriodDates);

export const updatePeriodSchema = periodFieldsSchema
  .extend({
    id: z.uuid({ error: "Periode tidak ditemukan." }),
  })
  .superRefine(validatePeriodDates);

export const periodIdSchema = z.object({
  id: z.uuid({ error: "Periode tidak ditemukan." }),
});

const positionFieldsSchema = z.object({
  name: requiredText(
    "Nama jabatan wajib diisi.",
    120,
    "Nama jabatan maksimal 120 karakter.",
  ),
  parentId: optionalUuid("Atasan tidak valid."),
  residentId: optionalUuid("Pemegang jabatan tidak valid."),
  layer: optionalLayer,
});

export const positionFormSchema = positionFieldsSchema.extend({
  periodId: z.uuid({ error: "Periode tidak ditemukan." }),
});

export const updatePositionSchema = positionFieldsSchema.extend({
  id: z.uuid({ error: "Jabatan tidak ditemukan." }),
});

export const assignPositionHolderSchema = z.object({
  id: z.uuid({ error: "Jabatan tidak ditemukan." }),
  residentId: nullableUuid("Pemegang jabatan tidak valid."),
});

export const archivePositionSchema = z.object({
  id: z.uuid({ error: "Jabatan tidak ditemukan." }),
  reason: requiredText(
    "Alasan arsip wajib diisi.",
    500,
    "Alasan arsip maksimal 500 karakter.",
  ),
});

export const structureOverviewSchema = z.object({
  periodId: optionalUuid("Periode tidak ditemukan."),
});

export const publishStructureSchema = z.object({
  periodId: z.uuid({ error: "Periode tidak ditemukan." }),
});

export const unpublishStructureSchema = z.object({});
