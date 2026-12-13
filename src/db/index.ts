import "server-only";

import { getDatabasePoolMax, getDatabaseUrl } from "@/lib/env";
import {
  createDatabase,
  type Database,
  type DatabaseConnection,
  type DbTransaction,
} from "./client";

const globalForDatabase = globalThis as typeof globalThis & {
  __simrtDatabase?: DatabaseConnection;
};

// Buat koneksi saat pertama dibutuhkan agar impor modul tidak langsung
// membutuhkan DATABASE_URL (misalnya saat build atau prerender).
function getConnection(): DatabaseConnection {
  const existing = globalForDatabase.__simrtDatabase;
  if (existing) {
    return existing;
  }

  const connection = createDatabase(getDatabaseUrl(), {
    max: getDatabasePoolMax(),
  });
  globalForDatabase.__simrtDatabase = connection;
  return connection;
}

export function getDb(): Database {
  return getConnection().db;
}

/**
 * Mengganti koneksi global saat test agar modul aplikasi memakai database uji
 * yang sama tanpa membaca DATABASE_URL aplikasi.
 */
export function setDatabaseForTests(
  connection: DatabaseConnection | undefined,
): void {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("setDatabaseForTests hanya tersedia saat test.");
  }

  globalForDatabase.__simrtDatabase = connection;
}

export function getPool(): DatabaseConnection["pool"] {
  return getConnection().pool;
}

export async function closeDatabase(): Promise<void> {
  const connection = globalForDatabase.__simrtDatabase;
  if (!connection) {
    return;
  }

  globalForDatabase.__simrtDatabase = undefined;
  await connection.pool.end();
}

export type { Database, DatabaseConnection, DbTransaction };
