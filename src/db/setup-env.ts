import { existsSync } from "node:fs";
import { resolve } from "node:path";

// Vitest tidak memuat .env.local otomatis. Muat eksplisit agar
// TEST_DATABASE_URL tersedia untuk test database; test lain tidak memerlukannya.
const envFile = resolve(process.cwd(), ".env.local");
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}
