import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import type { DatabaseConnection } from "@/db";
import { createDatabase } from "@/db/client";

export type TemporaryDatabase = {
  connection: DatabaseConnection;
  databaseName: string;
  url: string;
};

export async function createTemporaryDatabase(
  baseUrl: string,
  prefix = "simrt_test",
): Promise<TemporaryDatabase> {
  const databaseName = `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const admin = new Client({ connectionString: baseUrl });
  await admin.connect();

  try {
    await admin.query(`CREATE DATABASE "${databaseName}"`);
  } finally {
    await admin.end();
  }

  const url = new URL(baseUrl);
  url.pathname = `/${databaseName}`;
  const connection = createDatabase(url.toString(), { max: 5 });

  await migrate(connection.db, {
    migrationsFolder: resolve(process.cwd(), "drizzle"),
  });

  return { connection, databaseName, url: url.toString() };
}

export async function dropTemporaryDatabase(
  baseUrl: string,
  databaseName: string,
): Promise<void> {
  const admin = new Client({ connectionString: baseUrl });
  await admin.connect();

  try {
    await admin.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
  } finally {
    await admin.end();
  }
}
