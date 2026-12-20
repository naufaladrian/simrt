import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

import { setDatabaseForTests, type DatabaseConnection } from "@/db";
import { groups, organizations, periods, positions, residents } from "@/db/schema";
import { groupScoped, scoped } from "@/lib/scope";
import { buildPublicStructureSnapshot } from "@/modules/struktur/publication";
import { structurePublications } from "@/modules/struktur/schema";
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

  it("hanya menampilkan struktur yang telah dipublikasikan", async () => {
    const groupRows = await connection.db
      .select({ id: groups.id, type: groups.type })
      .from(groups)
      .where(scoped(orgId).where(groups));
    const bapakId = groupRows.find((group) => group.type === "bapak")!.id;
    const ibuId = groupRows.find((group) => group.type === "ibu")!.id;
    const bapakScope = groupScoped(orgId, bapakId);
    const ibuScope = groupScoped(orgId, ibuId);
    const [period] = await connection.db
      .insert(periods)
      .values(
        bapakScope.values(periods, {
          name: "Pengurus Bapak 2026",
          startDate: "2026-01-01",
          endDate: "2026-12-31",
        }),
      )
      .returning();
    const [resident] = await connection.db
      .insert(residents)
      .values(
        bapakScope.values(residents, {
          name: "Nama Pengurus Publik",
          age: 38,
          address: "Alamat Rahasia",
        }),
      )
      .returning({ id: residents.id });
    const [chair] = await connection.db
      .insert(positions)
      .values(
        bapakScope.values(positions, {
          periodId: period!.id,
          name: "Ketua Publik",
          residentId: resident!.id,
          parentId: null,
          layer: null,
        }),
      )
      .returning({
        id: positions.id,
        name: positions.name,
        parentId: positions.parentId,
        layer: positions.layer,
        createdAt: positions.createdAt,
        archivedAt: positions.archivedAt,
      });
    const snapshot = buildPublicStructureSnapshot(period!, [
      { ...chair!, residentName: "Nama Pengurus Publik" },
    ]);
    await connection.db.insert(structurePublications).values(
      bapakScope.values(structurePublications, {
        periodId: period!.id,
        snapshot,
      }),
    );
    const [ibuPeriod] = await connection.db
      .insert(periods)
      .values(
        ibuScope.values(periods, {
          name: "Pengurus Ibu Internal",
          startDate: "2026-01-01",
          endDate: "2026-12-31",
        }),
      )
      .returning({ id: periods.id });
    await connection.db.insert(positions).values(
      ibuScope.values(positions, {
        periodId: ibuPeriod!.id,
        name: "Tidak Boleh Tampil",
        parentId: null,
        residentId: null,
        layer: null,
      }),
    );

    const html = renderToStaticMarkup(await PublicHomePage());
    expect(html).toContain("Struktur Pengurus");
    expect(html).toContain("Bapak-bapak");
    expect(html).toContain("Pengurus Bapak 2026");
    expect(html).toContain("Ketua Publik");
    expect(html).toContain("Nama Pengurus Publik");
    expect(html).not.toContain("Alamat Rahasia");
    expect(html).not.toContain("Tidak Boleh Tampil");
    expect(html).not.toContain('id="judul-struktur-ibu"');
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
