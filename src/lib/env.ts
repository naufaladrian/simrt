import { z } from "zod";

const postgresUrl = (name: string) =>
  z
    .string({ error: `${name} wajib diisi.` })
    .trim()
    .min(1, `${name} wajib diisi.`)
    .regex(
      /^postgres(ql)?:\/\//,
      `${name} harus berupa URL PostgreSQL (postgres:// atau postgresql://).`,
    );

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const optionalPostgresUrl = (name: string) =>
  z.preprocess(emptyToUndefined, postgresUrl(name).optional());

const optionalPositiveInteger = (name: string) =>
  z.preprocess(
    emptyToUndefined,
    z
      .string({ error: `${name} harus berupa bilangan bulat positif.` })
      .trim()
      .regex(/^\d+$/, `${name} harus berupa bilangan bulat positif.`)
      .transform((value) => Number(value))
      .refine((value) => value > 0, `${name} harus berupa bilangan bulat positif.`)
      .optional(),
  );

const databaseEnvSchema = z.object({
  // URL PostgreSQL untuk aplikasi (src/db/index.ts).
  DATABASE_URL: postgresUrl("DATABASE_URL"),
  // URL PostgreSQL khusus drizzle-kit (migrate/studio); boleh kosong dan memakai DATABASE_URL.
  DATABASE_URL_UNPOOLED: optionalPostgresUrl("DATABASE_URL_UNPOOLED"),
  // Batas maksimum koneksi di pool; boleh kosong untuk memakai default driver.
  DATABASE_POOL_MAX: optionalPositiveInteger("DATABASE_POOL_MAX"),
});

export type DatabaseEnv = z.infer<typeof databaseEnvSchema>;

export type EnvSource = Record<string, string | undefined>;

/**
 * Memvalidasi env database dari sumber yang diberikan.
 * Pesan error sengaja tidak menyertakan nilai URL agar rahasia tidak bocor ke log.
 */
export function parseDatabaseEnv(source: EnvSource = process.env): DatabaseEnv {
  const parsed = databaseEnvSchema.safeParse(source);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join(" ");

    throw new Error(`Konfigurasi database tidak valid. ${details}`);
  }

  return parsed.data;
}

let cachedEnv: DatabaseEnv | undefined;

export function getDatabaseEnv(): DatabaseEnv {
  cachedEnv ??= parseDatabaseEnv();
  return cachedEnv;
}

export function getDatabaseUrl(): string {
  return getDatabaseEnv().DATABASE_URL;
}

export function getUnpooledDatabaseUrl(): string {
  return getDatabaseEnv().DATABASE_URL_UNPOOLED ?? getDatabaseUrl();
}

export function getDatabasePoolMax(): number | undefined {
  return getDatabaseEnv().DATABASE_POOL_MAX;
}

export const env = {
  get DATABASE_URL() {
    return getDatabaseUrl();
  },
  get DATABASE_URL_UNPOOLED() {
    return getUnpooledDatabaseUrl();
  },
  get DATABASE_POOL_MAX() {
    return getDatabasePoolMax();
  },
};
