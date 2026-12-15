import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { expect, it } from "vitest";
import { getDb, setDatabaseForTests, type DbTransaction } from "@/db";
import { createDatabase } from "@/db/client";
import { requireTestDatabase } from "@/test/db";

const databaseUrl = requireTestDatabase();
const itWithDatabase = databaseUrl ? it : it.skip;

async function withLegacySchema(
  check: (tx: DbTransaction, migrate: () => Promise<void>) => Promise<void>,
) {
  const connection = createDatabase(databaseUrl as string);
  setDatabaseForTests(connection);
  const schema = `test_group_${randomUUID().replaceAll("-", "")}`;
  const schemaName = sql.identifier(schema);
  const previous = readMigrationFiles({ migrationsFolder: "./drizzle" }).slice(0, 4);
  const migration = await readFile("drizzle/0004_auth_group_scope.sql", "utf8");
  const done = new Error("Uji migrasi selesai");

  try {
    await expect(getDb().transaction(async (tx) => {
      await tx.execute(sql`CREATE SCHEMA ${schemaName}`);
      await tx.execute(sql`SET LOCAL search_path TO ${schemaName}`);

      // Jalankan SQL migrasi di schema privat agar test lain tetap bisa memakai public.
      const apply = async (statements: string[]) => {
        for (const statement of statements) {
          await tx.execute(sql.raw(statement.replaceAll('"public".', `"${schema}".`)));
        }
      };
      await apply(previous.flatMap(({ sql: statements }) => statements));
      await check(tx, () => apply(migration.split("--> statement-breakpoint")));
      throw done;
    })).rejects.toBe(done);
  } finally {
    setDatabaseForTests(undefined);
    await connection.pool.end();
  }
}

itWithDatabase("memetakan akun, peran dan izin lama ke bapak sambil mempertahankan ID dan slug", async () => {
  await withLegacySchema(async (tx, migrate) => {
    const expected = [];
    for (const suffix of ["a", "b"]) {
      const orgId = randomUUID();
      const groupId = randomUUID();
      const roleId = randomUUID();
      const userId = randomUUID();
      const permissionId = randomUUID();
      const slug = `rt-lama-${suffix}`;
      await tx.execute(sql`
        INSERT INTO organizations (id, name, slug, rt, rw)
        VALUES (${orgId}, 'RT Lama', ${slug}, '001', '001')
      `);
      await tx.execute(sql`
        INSERT INTO groups (id, org_id, type, name)
        VALUES (${groupId}, ${orgId}, 'bapak', 'Bapak-bapak')
      `);
      await tx.execute(sql`
        INSERT INTO groups (org_id, type, name) VALUES (${orgId}, 'ibu', 'Ibu-ibu')
      `);
      await tx.execute(sql`
        INSERT INTO roles (id, org_id, name) VALUES (${roleId}, ${orgId}, 'Peran Lama')
      `);
      await tx.execute(sql`
        INSERT INTO users (id, org_id, role_id, username, name, password_hash)
        VALUES (${userId}, ${orgId}, ${roleId}, ${`ibu-${suffix}`}, 'Pengguna Lama', 'fixture')
      `);
      await tx.execute(sql`
        INSERT INTO role_permissions (id, org_id, role_id, module, action)
        VALUES (${permissionId}, ${orgId}, ${roleId}, 'warga', 'lihat')
      `);
      expected.push({ orgId, slug, groupId, roleId, userId, permissionId });
    }

    await migrate();
    const { rows } = await tx.execute(sql`
      SELECT o.id AS "orgId", o.slug, g.id AS "groupId", r.id AS "roleId",
             u.id AS "userId", p.id AS "permissionId"
      FROM organizations o
      JOIN groups g ON g.org_id = o.id AND g.type = 'bapak'
      JOIN roles r ON r.org_id = o.id AND r.group_id = g.id
      JOIN users u ON u.org_id = o.id AND u.group_id = g.id AND u.role_id = r.id
      JOIN role_permissions p ON p.org_id = o.id AND p.group_id = g.id AND p.role_id = r.id
      ORDER BY o.slug
    `);
    expect(rows).toEqual(expected);
  });
});

itWithDatabase("menjelaskan kegagalan jika RT lama tidak memiliki kelompok bapak", async () => {
  await withLegacySchema(async (tx, migrate) => {
    await tx.execute(sql`
      INSERT INTO organizations (name, slug, rt, rw) VALUES ('RT Lama', 'rt-lama', '001', '001')
    `);
    await expect(migrate()).rejects.toMatchObject({
      cause: { message: expect.stringContaining("tidak memiliki kelompok bapak") },
    });
  });
});
