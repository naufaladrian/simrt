import { z } from "zod";
import { organizationIdentitySchema } from "@/lib/organization";

export const MAX_ADDRESS_LENGTH = 300;
export const MAX_DESCRIPTION_LENGTH = 500;
export const MAX_RULES_LENGTH = 10_000;

const RAW_HTML_PATTERN = /<\/?[a-zA-Z][^>]*>|<!--|<![a-zA-Z]/;

/** Menolak teks yang tampak seperti tag HTML mentah. */
export function containsRawHtml(value: string): boolean {
  return RAW_HTML_PATTERN.test(value);
}

const HTML_ERROR_MESSAGE = "Teks tidak boleh berisi HTML.";

const optionalPlainText = (max: number, maxMessage: string) =>
  z
    .string()
    .trim()
    .max(max, maxMessage)
    .optional()
    .transform((value) => (value === "" ? undefined : value));

export const organizationProfileSchema = organizationIdentitySchema
  .extend({
    address: optionalPlainText(
      MAX_ADDRESS_LENGTH,
      `Alamat maksimal ${MAX_ADDRESS_LENGTH} karakter.`,
    ),
    description: optionalPlainText(
      MAX_DESCRIPTION_LENGTH,
      `Deskripsi singkat maksimal ${MAX_DESCRIPTION_LENGTH} karakter.`,
    ),
  })
  .superRefine((data, ctx) => {
    for (const [key, value] of Object.entries(data)) {
      if (typeof value === "string" && containsRawHtml(value)) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: HTML_ERROR_MESSAGE,
        });
      }
    }
  });

export type OrganizationProfileInput = z.input<
  typeof organizationProfileSchema
>;

export const rulesDraftSchema = z.object({
  draft: z
    .string({ error: "Tata tertib harus berupa teks." })
    .trim()
    .max(
      MAX_RULES_LENGTH,
      `Tata tertib maksimal ${MAX_RULES_LENGTH} karakter.`,
    )
    .refine((value) => !containsRawHtml(value), HTML_ERROR_MESSAGE),
});

export type RulesDraftInput = z.input<typeof rulesDraftSchema>;

export const emptySettingsSchema = z.object({});
