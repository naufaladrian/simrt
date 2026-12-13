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

const databaseEnvSchema = z.object({
  // Pooled: dipakai aplikasi (src/db/index.ts).
  DATABASE_URL: postgresUrl("DATABASE_URL"),
  // Direct: khusus drizzle-kit (migrate/studio).
  DATABASE_URL_UNPOOLED: postgresUrl("DATABASE_URL_UNPOOLED"),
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
  return getDatabaseEnv().DATABASE_URL_UNPOOLED;
}

export const env = {
  get DATABASE_URL() {
    return getDatabaseUrl();
  },
  get DATABASE_URL_UNPOOLED() {
    return getUnpooledDatabaseUrl();
  },
};
