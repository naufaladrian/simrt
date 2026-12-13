import { existsSync } from "node:fs";
import { resolve } from "node:path";

// Vitest tidak memuat .env.local otomatis. Muat eksplisit untuk test yang
// membutuhkan DATABASE_URL; test tanpa database tetap berjalan tanpa file ini.
const envFile = resolve(process.cwd(), ".env.local");
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}
