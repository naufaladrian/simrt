import "server-only";

import { getDatabaseUrl } from "@/lib/env";
import { createDatabase, type DatabaseConnection } from "./client";

// Koneksi aplikasi memakai DATABASE_URL pooled (Neon WebSocket Pool).
// Pool ini mendukung transaksi interaktif; neon-http tidak mendukungnya.
const globalForDatabase = globalThis as typeof globalThis & {
  __simrtDatabase?: DatabaseConnection;
};

const connection =
  globalForDatabase.__simrtDatabase ?? createDatabase(getDatabaseUrl());

// Simpan singleton saat development agar hot reload tidak membuka pool baru terus-menerus.
if (process.env.NODE_ENV !== "production") {
  globalForDatabase.__simrtDatabase = connection;
}

export const db = connection.db;
export const pool = connection.pool;
export type { DatabaseConnection };
