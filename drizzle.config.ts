import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "drizzle-kit";
import { getUnpooledDatabaseUrl } from "./src/lib/env";

// drizzle-kit tidak membaca .env.local otomatis seperti Next.js.
// Muat eksplisit dari root proyek; variabel dari shell tetap diutamakan.
const envFile = resolve(process.cwd(), ".env.local");
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    // Migrasi memakai DATABASE_URL_UNPOOLED; nilainya boleh sama dengan DATABASE_URL.
    url: getUnpooledDatabaseUrl(),
  },
});
