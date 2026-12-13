import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// Satu driver pg dipakai agar bisa berpindah antar-PostgreSQL hanya lewat URL,
// dan transaksi interaktif (db.transaction) didukung.
export type Database = NodePgDatabase<typeof schema>;
export type DbTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export type DatabaseConnection = ReturnType<typeof createDatabase>;

export function createDatabase(
  connectionString: string,
  opts: { max?: number; connectionTimeoutMillis?: number } = {},
) {
  const pool = new Pool({
    connectionString,
    max: opts.max ?? 5,
    connectionTimeoutMillis: opts.connectionTimeoutMillis ?? 10_000,
  });

  // Catat pesan singkat tanpa URL agar error koneksi idle tidak menjatuhkan proses.
  pool.on("error", (error: Error) => {
    console.error("Koneksi database idle gagal:", error.message);
  });

  const db = drizzle({ client: pool, schema });

  return { db, pool };
}
