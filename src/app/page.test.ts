import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

import { setDatabaseForTests, type DatabaseConnection } from "@/db";
import { organizations } from "@/db/schema";
import { requireTestDatabase } from "@/test/db";
import { createOrganizationFixture } from "@/test/organizations";
import {
  createTemporaryDatabase,
  dropTemporaryDatabase,
} from "@/test/temporary-database";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => {}),
}));

vi.mock("next/server", () => ({
  connection: mocks.connection,
}));

import PublicHomePage from "./page";

const testDatabaseUrl = requireTestDatabase();
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

describeWithDatabase("halaman publik /", () => {
  let connection: DatabaseConnection;
  let databaseName = "";
  let orgId = "";

  beforeAll(async () => {
    const temporary = await createTemporaryDatabase(
      testDatabaseUrl as string,
      "simrt_home_public",
    );
    connection = temporary.connection;
    databaseName = temporary.databaseName;
    setDatabaseForTests(connection);

    const fixture = await createOrganizationFixture(connection.db, {
      orgName: "RT Halaman Publik",
      slug: `rt-home-${randomUUID().slice(0, 8)}`,
      rt: "007",
      rw: "008",
      kelurahan: "Kelurahan Mawar",
      kecamatan: "Kecamatan Melati",
      kota: "Kota Kenanga",
      admin: {
        name: "Admin Publik",
        username: `admin-home-${randomUUID().slice(0, 8)}`,
      },
    });
    orgId = fixture.orgId;
  });

  beforeEach(() => {
    mocks.connection.mockClear();
  });

  afterAll(async () => {
    if (!connection) return;
    setDatabaseForTests(undefined);
    await connection.pool.end();
    await dropTemporaryDatabase(testDatabaseUrl as string, databaseName);
  });

  it("menampilkan profil, tata tertib terpublikasi, kas, dan pengumuman", async () => {
    await connection.db
      .update(organizations)
      .set({
        address: "Jalan Mawar No. 7",
        description: "Profil singkat RT untuk halaman publik.",
        rulesDraft: "Draf rahasia yang belum boleh tampil.",
        rulesPublished: null,
        rulesPublishedAt: null,
      })
      .where(eq(organizations.id, orgId));

    const htmlBeforePublish = renderToStaticMarkup(
      await PublicHomePage(),
    );
    expect(htmlBeforePublish).toContain("RT Halaman Publik");
    expect(htmlBeforePublish).toContain("Profil singkat RT untuk halaman publik.");
    expect(htmlBeforePublish).toContain("Jalan Mawar No. 7");
    expect(htmlBeforePublish).not.toContain("Draf rahasia yang belum boleh tampil.");
    expect(htmlBeforePublish).not.toContain("judul-tata-tertib");
    expect(htmlBeforePublish).toContain("Transparansi Kas");
    expect(htmlBeforePublish).toContain("Pengumuman Warga");

    await connection.db
      .update(organizations)
      .set({
        rulesPublished: "Tata tertib resmi RT.\nWajib menjaga keamanan.",
        rulesPublishedAt: new Date("2026-12-19T03:00:00.000Z"),
      })
      .where(eq(organizations.id, orgId));

    const htmlAfterPublish = renderToStaticMarkup(
      await PublicHomePage(),
    );
    expect(htmlAfterPublish).toContain("Tata Tertib");
    expect(htmlAfterPublish).toContain("Tata tertib resmi RT.");
    expect(htmlAfterPublish).toContain("Wajib menjaga keamanan.");
    expect(htmlAfterPublish).not.toContain("Draf rahasia yang belum boleh tampil.");
  });

  it("tidak menampilkan data organisasi bila ada lebih dari satu organisasi", async () => {
    await createOrganizationFixture(connection.db, {
      orgName: "RT Organisasi Lain",
      slug: `rt-lain-${randomUUID().slice(0, 8)}`,
      admin: {
        name: "Admin Lain",
        username: `admin-lain-${randomUUID().slice(0, 8)}`,
      },
    });

    const html = renderToStaticMarkup(await PublicHomePage());
    expect(html).toContain("Halaman publik tidak dapat ditentukan");
    expect(html).not.toContain("RT Halaman Publik");
    expect(html).not.toContain("Profil singkat RT untuk halaman publik.");
    expect(html).not.toContain("Tata tertib resmi RT.");
  });
});
