import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { setDatabaseForTests, type DatabaseConnection } from "@/db";
import { requireTestDatabase } from "@/test/db";
import { createOrganizationFixture } from "@/test/organizations";
import {
  createTemporaryDatabase,
  dropTemporaryDatabase,
} from "@/test/temporary-database";
import { PublicOrganizationProfile } from "./components/public-organization-profile";
import { getPublicOrganizationProfile } from "./queries";

const testDatabaseUrl = requireTestDatabase();
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

describeWithDatabase("profil publik dan tata tertib", () => {
  let connection: DatabaseConnection;
  let databaseName = "";

  beforeAll(async () => {
    const temporary = await createTemporaryDatabase(
      testDatabaseUrl as string,
      "simrt_profil_publik",
    );
    connection = temporary.connection;
    databaseName = temporary.databaseName;
    setDatabaseForTests(connection);
  });

  afterAll(async () => {
    if (!connection) return;
    setDatabaseForTests(undefined);
    await connection.pool.end();
    await dropTemporaryDatabase(testDatabaseUrl as string, databaseName);
  });

  it("mengembalikan state kosong saat belum ada organisasi", async () => {
    await expect(getPublicOrganizationProfile()).resolves.toEqual({
      status: "empty",
    });
  });

  it("menampilkan profil organisasi tunggal tanpa membocorkan draf", async () => {
    await createOrganizationFixture(connection.db, {
      orgName: "RT Publik Tunggal",
      slug: `rt-publik-${randomUUID().slice(0, 8)}`,
      rt: "003",
      rw: "004",
      kelurahan: "Kelurahan Kenanga",
      kecamatan: "Kecamatan Anggrek",
      kota: "Kota Melati",
      admin: {
        name: "Admin Publik",
        username: `admin-publik-${randomUUID().slice(0, 8)}`,
      },
    });

    const state = await getPublicOrganizationProfile();
    expect(state).toMatchObject({
      status: "ready",
      organization: {
        name: "RT Publik Tunggal",
        rt: "003",
        rw: "004",
        kelurahanDesa: "Kelurahan Kenanga",
        kecamatan: "Kecamatan Anggrek",
        kotaKabupaten: "Kota Melati",
        address: null,
        description: null,
        rules: null,
        rulesPublishedAt: null,
      },
    });
  });

  it("mengembalikan state ambigu saat lebih dari satu organisasi terdaftar", async () => {
    await createOrganizationFixture(connection.db, {
      orgName: "RT Publik Kedua",
      slug: `rt-publik-${randomUUID().slice(0, 8)}`,
      rt: "005",
      rw: "006",
      admin: {
        name: "Admin Publik Dua",
        username: `admin-publik-${randomUUID().slice(0, 8)}`,
      },
    });

    await expect(getPublicOrganizationProfile()).resolves.toEqual({
      status: "ambiguous",
    });
  });

  it("merender profil dan tata tertib sebagai teks aman per paragraf", () => {
    const withoutRules = renderToStaticMarkup(
      createElement(PublicOrganizationProfile, {
        profile: {
          name: "RT Publik",
          rt: "003",
          rw: "004",
          kelurahanDesa: "Kelurahan Kenanga",
          kecamatan: "Kecamatan Anggrek",
          kotaKabupaten: "Kota Melati",
          address: "Jalan Kenanga No. 5",
          description: "RT yang rukun.\nPeduli kebersihan.",
          rules: null,
          rulesPublishedAt: null,
        },
      }),
    );
    expect(withoutRules).toContain("Profil RT");
    expect(withoutRules).toContain("Jalan Kenanga No. 5");
    expect(withoutRules).toContain("<p>RT yang rukun.</p>");
    expect(withoutRules).toContain("<p>Peduli kebersihan.</p>");
    expect(withoutRules).not.toContain("Tata Tertib");

    const withRules = renderToStaticMarkup(
      createElement(PublicOrganizationProfile, {
        profile: {
          name: "RT Publik",
          rt: "003",
          rw: "004",
          kelurahanDesa: "Kelurahan Kenanga",
          kecamatan: "Kecamatan Anggrek",
          kotaKabupaten: "Kota Melati",
          address: null,
          description: null,
          rules: "Baris pertama tata tertib.\n<b>teks tidak dieksekusi</b>",
          rulesPublishedAt: new Date("2026-12-19T03:00:00.000Z"),
        },
      }),
    );
    expect(withRules).toContain("Tata Tertib");
    expect(withRules).toContain("<p>Baris pertama tata tertib.</p>");
    expect(withRules).toContain("&lt;b&gt;teks tidak dieksekusi&lt;/b&gt;");
    expect(withRules).not.toContain("<b>teks tidak dieksekusi</b>");
    expect(withRules).not.toContain("Profil RT");
  });
});
