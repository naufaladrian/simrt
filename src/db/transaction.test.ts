import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { requireTestDatabase } from "../test/db";
import { createDatabase } from "./client";

const databaseUrl = requireTestDatabase();
const itWithDatabase = databaseUrl ? it : it.skip;

describe("transaksi database", () => {
  itWithDatabase(
    "menggulung insert lewat Pool node-postgres",
    async () => {
      const { db, pool } = createDatabase(databaseUrl as string);

      try {
        await db.execute(sql`drop table if exists simrt_transaction_probe`);
        await db.execute(
          sql`create table simrt_transaction_probe (
            id integer primary key,
            catatan text not null
          )`,
        );

        await expect(
          db.transaction(async (tx) => {
            await tx.execute(
              sql`insert into simrt_transaction_probe (id, catatan)
                  values (1, 'uji rollback')`,
            );

            const inside = await tx.execute<{ row_count: number }>(
              sql`select count(*)::int as row_count from simrt_transaction_probe`,
            );
            expect(inside.rows[0]?.row_count).toBe(1);

            throw new Error("rollback uji");
          }),
        ).rejects.toThrow("rollback uji");

        const result = await db.execute<{ row_count: number }>(
          sql`select count(*)::int as row_count from simrt_transaction_probe`,
        );

        expect(result.rows[0]?.row_count).toBe(0);
      } finally {
        await db.execute(sql`drop table if exists simrt_transaction_probe`);
        await pool.end();
      }
    },
    20_000,
  );
});
