import { neonConfig, Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import ws from "ws";
import * as schema from "./schema";

// Driver neon-serverless lewat WebSocket dipilih karena Pool mendukung
// transaksi interaktif (db.transaction). Driver neon-http hanya mendukung
// transaksi non-interaktif, sedangkan node-postgres bukan driver Neon.
// `ws` dipakai agar tetap kompatibel di Node.js < 22 yang belum punya WebSocket.
neonConfig.webSocketConstructor = ws;

export type DatabaseConnection = ReturnType<typeof createDatabase>;

export function createDatabase(connectionString: string) {
  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: 10_000,
  });

  const db = drizzle({ client: pool, schema });

  return { db, pool };
}
