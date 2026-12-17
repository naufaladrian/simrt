import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setDatabaseForTests, type DatabaseConnection } from "@/db";
import { requireTestDatabase } from "@/test/db";
import { createOrganizationFixture } from "@/test/organizations";
import {
  createTemporaryDatabase,
  dropTemporaryDatabase,
  type TemporaryDatabase,
} from "@/test/temporary-database";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
  connection: vi.fn(async () => {}),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));
vi.mock("next/server", () => ({
  connection: mocks.connection,
}));

import RegistrationPage from "./page";

const testDatabaseUrl = requireTestDatabase();
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

describeWithDatabase("/daftar", () => {
  let temporary: TemporaryDatabase;
  let connection: DatabaseConnection;

  beforeAll(async () => {
    temporary = await createTemporaryDatabase(
      testDatabaseUrl as string,
      "simrt_daftar",
    );
    connection = temporary.connection;
    setDatabaseForTests(connection);
  });

  beforeEach(async () => {
    mocks.redirect.mockClear();
    await connection.db.execute(
      sql.raw(`
        TRUNCATE TABLE
          audit_logs,
          sessions,
          users,
          role_permissions,
          roles,
          groups,
          organizations,
          cash_transactions,
          cash_categories,
          residents,
          rate_limits
        RESTART IDENTITY CASCADE
      `),
    );
  });

  afterAll(async () => {
    setDatabaseForTests(undefined);
    await connection.pool.end();
    await dropTemporaryDatabase(
      testDatabaseUrl as string,
      temporary.databaseName,
    );
  });

  it("menampilkan formulir saat database masih kosong", async () => {
    await expect(RegistrationPage()).resolves.toBeTruthy();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("mengalihkan akses langsung ke / saat organisasi sudah ada", async () => {
    await createOrganizationFixture(connection.db, {
      orgName: "RT Sudah Ada",
      slug: "rt-sudah-ada",
      rt: "001",
      rw: "001",
      admin: {
        name: "Admin Sudah Ada",
        username: "admin-sudah-ada",
      },
    });

    await expect(RegistrationPage()).rejects.toThrow("redirect:/");
    expect(mocks.redirect).toHaveBeenCalledWith("/");
  });
});
