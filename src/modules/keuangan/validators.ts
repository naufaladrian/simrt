import { pageSchema } from "@/lib/pagination";
import { z } from "zod";
import { MAX_DUES_YEAR, MIN_DUES_YEAR } from "./dues-period";

export const cashTransactionTypes = ["kas_rutin", "income", "expense"] as const;

const requiredText = (message: string, max: number, maxMessage: string) =>
  z.string({ error: "Isian harus berupa teks." }).trim()
    .min(1, message)
    .max(max, maxMessage);

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const datePattern = /^(\d{4})-(\d{2})-(\d{2})$/;
const monthPattern = /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/;

function isValidDateString(value: string): boolean {
  const match = datePattern.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export const cashDateSchema = z
  .string({ error: "Tanggal tidak valid." })
  .trim()
  .regex(datePattern, "Tanggal tidak valid.")
  .refine(isValidDateString, "Tanggal tidak valid.");

const optionalDate = z.preprocess(emptyToUndefined, cashDateSchema.optional());

const amountMessage =
  "Nominal harus berupa bilangan bulat rupiah lebih dari 0.";

const amountSchema = z.preprocess(
  (value) => {
    if (typeof value === "string") {
      const trimmed = value.trim();
      return /^\d+$/.test(trimmed) ? Number(trimmed) : value;
    }
    return value;
  },
  z
    .int({ error: amountMessage })
    .min(1, amountMessage)
    .max(2_147_483_647, "Nominal melebihi batas yang dapat disimpan."),
);

const transactionTypeSchema = z.enum(cashTransactionTypes, {
  error: "Jenis transaksi tidak valid.",
});

const optionalDescription = z.preprocess(
  emptyToUndefined,
  z
    .string({ error: "Deskripsi harus berupa teks." })
    .trim()
    .max(500, "Deskripsi maksimal 500 karakter.")
    .optional(),
);

export const trackingYearSchema = z
  .number({ error: "Tahun pemantauan iuran tidak valid." })
  .int("Tahun pemantauan iuran tidak valid.")
  .min(MIN_DUES_YEAR, "Tahun pemantauan iuran tidak valid.")
  .max(MAX_DUES_YEAR, "Tahun pemantauan iuran tidak valid.");

export const transactionFormSchema = z
  .object({
    type: transactionTypeSchema,
    categoryId: z.uuid({ error: "Kategori tidak ditemukan." }),
    residentId: z.preprocess(
      emptyToUndefined,
      z.uuid({ error: "Warga tidak valid." }).nullish(),
    ),
    amount: amountSchema,
    transactionDate: cashDateSchema,
    periodMonth: z.preprocess(
      emptyToUndefined,
      z
        .string({ error: "Bulan iuran harus berupa teks." })
        .trim()
        .regex(monthPattern, "Format bulan iuran tidak valid.")
        .optional(),
    ),
    description: optionalDescription,
  })
  .superRefine((data, ctx) => {
    if (data.type === "kas_rutin") {
      const period = data.periodMonth ?? data.transactionDate.slice(0, 7);
      if (monthPattern.test(period) && !trackingYearSchema.safeParse(Number(period.slice(0, 4))).success) {
        ctx.addIssue({
          code: "custom",
          path: ["periodMonth"],
          message: `Pilih bulan iuran antara Januari ${MIN_DUES_YEAR} dan Desember ${MAX_DUES_YEAR}.`,
        });
      }
    }

    if (data.type === "kas_rutin" && !data.residentId) {
      ctx.addIssue({
        code: "custom",
        path: ["residentId"],
        message: "Warga wajib dipilih untuk kas rutin.",
      });
    }

    if (data.type !== "kas_rutin" && !data.description) {
      ctx.addIssue({
        code: "custom",
        path: ["description"],
        message: "Deskripsi wajib diisi.",
      });
    }
  })
  .transform((data) => ({
    ...data,
    residentId: data.type === "kas_rutin" ? (data.residentId ?? null) : null,
    description: data.description ?? "",
    periodMonth:
      data.type === "kas_rutin"
        ? `${data.periodMonth ?? data.transactionDate.slice(0, 7)}-01`
        : null,
  }));

export const transactionIdSchema = z.object({
  id: z.uuid({ error: "Data transaksi tidak ditemukan." }),
});

export const trackingTransactionListSchema = z.object({
  categoryId: z.uuid({ error: "Kategori tidak ditemukan." }),
  year: trackingYearSchema,
});

export const trackingPageSchema = trackingTransactionListSchema.extend({
  page: pageSchema,
  search: z.string().trim().max(150, "Pencarian maksimal 150 karakter.").default(""),
  status: z.enum(["all", "paid", "unpaid"]).default("all"),
  focusId: z.uuid().optional(),
});

export const cancelTransactionSchema = transactionIdSchema.extend({
  reason: requiredText(
    "Alasan pembatalan wajib diisi.",
    500,
    "Alasan pembatalan maksimal 500 karakter.",
  ),
});

export const transactionListSchema = z
  .object({
    page: pageSchema,
    type: transactionTypeSchema,
    startDate: optionalDate,
    endDate: optionalDate,
    categoryId: z.preprocess(
      emptyToUndefined,
      z.uuid({ error: "Kategori tidak ditemukan." }).optional(),
    ),
    search: z.preprocess(
      emptyToUndefined,
      z
        .string({ error: "Kata kunci pencarian tidak valid." })
        .trim()
        .max(100, "Kata kunci pencarian maksimal 100 karakter.")
        .optional(),
    ),
  })
  .refine(
    (data) =>
      !data.startDate || !data.endDate || data.startDate <= data.endDate,
    { message: "Tanggal mulai tidak boleh setelah tanggal akhir.", path: ["endDate"] },
  );

export const reportSchema = z
  .object({
    startDate: cashDateSchema,
    endDate: cashDateSchema,
  })
  .refine((data) => data.startDate <= data.endDate, {
    message: "Tanggal mulai tidak boleh setelah tanggal akhir.",
    path: ["endDate"],
  });

export const categoryFormSchema = z.object({
  name: requiredText("Nama kategori wajib diisi.", 80, "Nama kategori maksimal 80 karakter."),
  type: transactionTypeSchema,
  duesStartMonth: z.preprocess(
    emptyToUndefined,
    z
      .string({ error: "Bulan mulai iuran harus berupa teks." })
      .trim()
      .regex(monthPattern, "Format bulan mulai iuran tidak valid.")
      .optional(),
  ),
});

export const categoryIdSchema = z.object({
  id: z.uuid({ error: "Data kategori tidak ditemukan." }),
});

export const updateCategorySchema = categoryFormSchema.extend(categoryIdSchema.shape);

export const archiveCategorySchema = categoryIdSchema.extend({
  reason: requiredText(
    "Alasan arsip wajib diisi.",
    500,
    "Alasan arsip maksimal 500 karakter.",
  ),
});

export const emptyInputSchema = z.object({});
