import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { setDatabaseForTests, type DatabaseConnection } from "@/db";
import { groups, roles, users } from "@/db/schema";
import type { ActionResult } from "@/lib/errors";
import { groupScoped, scoped } from "@/lib/scope";
import { insertSession } from "@/lib/session";
import { requireTestDatabase } from "@/test/db";
import { createOrganizationFixture } from "@/test/organizations";
import {
  createTemporaryDatabase,
  dropTemporaryDatabase,
} from "@/test/temporary-database";
import { PublicPortal } from "@/modules/keuangan/components/public-cash-portal";
import { getPublicCashPortal } from "@/modules/keuangan/queries";
import {
  archiveActivity,
  createActivity,
  publishActivity,
  unpublishActivity,
} from "./actions";
import { PublicAnnouncements } from "./components/public-announcements";
import { getPublicAnnouncements } from "./queries";

const mocks = vi.hoisted(() => ({
  cookie: { value: "" },
  revalidatePath: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (mocks.cookie.value ? { value: mocks.cookie.value } : undefined),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const testDatabaseUrl = requireTestDatabase();
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

const baseFields = {
  description: "Kegiatan warga RT.",
  location: "Balai Warga",
  startsAt: "2026-12-14T07:00:00+07:00",
  endsAt: "2026-12-14T10:30:00+07:00",
};

function readResult<T>(result: ActionResult<T>): T {
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

describeWithDatabase("pengumuman kegiatan publik", () => {
  let connection: DatabaseConnection;
  let databaseName = "";
  let orgId = "";
  let adminBapakUsername = "";
  let adminBapakName = "";

  async function createAccount(orgIdValue: string, groupId: string) {
    const scope = groupScoped(orgIdValue, groupId);
    const [role] = await connection.db
      .select({ id: roles.id })
      .from(roles)
      .where(scope.where(roles, eq(roles.name, "Seksi Kegiatan")));
    const [user] = await connection.db
      .insert(users)
      .values(
        scope.values(users, {
          roleId: role.id,
          name: "Pengurus Ibu",
          username: `ibu-${randomUUID().slice(0, 12)}`,
          passwordHash: "hash-fiktif",
        }),
      )
      .returning({ id: users.id });
    const session = await insertSession(connection.db, user.id, orgIdValue);
    return { token: session.token, userId: user.id };
  }

  beforeAll(async () => {
    const temporary = await createTemporaryDatabase(
      testDatabaseUrl as string,
      "simrt_kegiatan_publik",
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

  it("mengembalikan state kosong sebelum ada RT", async () => {
    await expect(getPublicAnnouncements()).resolves.toEqual({ status: "empty" });
  });

  it("menampilkan pengumuman terbit dari kedua kelompok dengan label dan tanpa data privat", async () => {
    const registered = await createOrganizationFixture(connection.db, {
      orgName: "RT Publik Kegiatan",
      slug: `rt-publik-kegiatan-${randomUUID().slice(0, 8)}`,
      rt: "012",
      rw: "003",
      kelurahan: "Kelurahan Uji",
      kecamatan: "Kecamatan Uji",
      kota: "Kota Uji",
      admin: {
        name: "Admin Bapak Uji",
        username: `admin-bapak-${randomUUID().slice(0, 8)}`,
      },
    });
    orgId = registered.orgId;
    adminBapakUsername = registered.adminUsername;
    adminBapakName = registered.adminName;
    const tokenBapak = registered.sessionToken;

    const groupRows = await connection.db
      .select({ id: groups.id, type: groups.type })
      .from(groups)
      .where(scoped(orgId).where(groups));
    const groupIbu = groupRows.find((group) => group.type === "ibu")!.id;
    const tokenIbu = (await createAccount(orgId, groupIbu)).token;

    mocks.cookie.value = tokenBapak;
    readResult(
      await createActivity({
        ...baseFields,
        title: "Draf Bapak Rahasia",
        description: "Deskripsi draf bapak.",
      }),
    );

    const kerjaBaktiId = readResult(
      await createActivity({
        ...baseFields,
        title: "Kerja Bakti Bersih Saluran Air",
        description: "Warga dimohon membawa peralatan kebersihan.",
        location: "Gang 1 sampai Gang 3",
      }),
    ).id;
    readResult(await publishActivity({ id: kerjaBaktiId }));

    const pastId = readResult(
      await createActivity({
        ...baseFields,
        title: "Lomba Warga HUT RI",
        description: "Lomba tahunan warga yang sudah berlalu.",
        location: "Lapangan Serbaguna",
        startsAt: "2025-08-17T08:00:00+07:00",
        endsAt: "2025-08-17T16:00:00+07:00",
      }),
    ).id;
    readResult(await publishActivity({ id: pastId }));

    const cancelledId = readResult(
      await createActivity({
        ...baseFields,
        title: "Kegiatan Batal Terbit",
      }),
    ).id;
    readResult(await publishActivity({ id: cancelledId }));
    readResult(await unpublishActivity({ id: cancelledId }));

    const archivedId = readResult(
      await createActivity({
        ...baseFields,
        title: "Kegiatan Arsip Rahasia",
      }),
    ).id;
    readResult(await publishActivity({ id: archivedId }));
    readResult(
      await archiveActivity({
        id: archivedId,
        reason: "Rahasia alasan arsip",
      }),
    );

    mocks.cookie.value = tokenIbu;
    readResult(
      await createActivity({
        ...baseFields,
        title: "Draf Ibu Rahasia",
        description: "Deskripsi draf ibu.",
      }),
    );
    const posyanduId = readResult(
      await createActivity({
        ...baseFields,
        title: "Posyandu Balita dan Lansia",
        description: "Pemeriksaan kesehatan gratis untuk balita dan lansia.",
        location: "Balai Warga RT",
        startsAt: "2026-12-09T08:30:00+07:00",
        endsAt: "2026-12-09T11:30:00+07:00",
      }),
    ).id;
    readResult(await publishActivity({ id: posyanduId }));

    // Akses publik tanpa sesi.
    mocks.cookie.value = "";

    const result = await getPublicAnnouncements();
    expect(result.status).toBe("ready");
    if (result.status !== "ready") throw new Error("Status tidak siap.");

    const announcements = result.announcements;
    expect(announcements.map((announcement) => announcement.title)).toEqual([
      "Lomba Warga HUT RI",
      "Posyandu Balita dan Lansia",
      "Kerja Bakti Bersih Saluran Air",
    ]);
    expect(
      announcements.find(
        (announcement) => announcement.title === "Posyandu Balita dan Lansia",
      ),
    ).toMatchObject({ groupLabel: "Ibu-ibu" });
    expect(
      announcements.find(
        (announcement) => announcement.title === "Kerja Bakti Bersih Saluran Air",
      ),
    ).toMatchObject({ groupLabel: "Bapak-bapak" });

    for (const announcement of announcements) {
      expect(Object.keys(announcement).sort()).toEqual(
        [
          "description",
          "endsAt",
          "groupLabel",
          "id",
          "location",
          "startsAt",
          "title",
        ].sort(),
      );
    }

    const serialized = JSON.stringify(announcements);
    expect(serialized).not.toContain("Draf Bapak Rahasia");
    expect(serialized).not.toContain("Draf Ibu Rahasia");
    expect(serialized).not.toContain("Kegiatan Batal Terbit");
    expect(serialized).not.toContain("Kegiatan Arsip Rahasia");
    expect(serialized).not.toContain("Rahasia alasan arsip");
    expect(serialized).not.toContain(adminBapakUsername);
    expect(serialized).not.toContain(adminBapakName);
    expect(serialized).not.toContain(registered.adminUserId);

    const cashState = await getPublicCashPortal();
    expect(cashState.status).toBe("ready");
    if (cashState.status !== "ready") throw new Error("Kas tidak siap.");

    const html = renderToStaticMarkup(
      createElement(PublicPortal, {
        state: cashState,
        announcements: createElement(PublicAnnouncements, {
          organization: cashState.organization,
          announcements,
        }),
      }),
    );
    expect(html).toContain("Pengumuman Warga");
    expect(html).toContain("Kerja Bakti Bersih Saluran Air");
    expect(html).toContain("Posyandu Balita dan Lansia");
    expect(html).toContain("Bapak-bapak");
    expect(html).toContain("Ibu-ibu");
    expect(html).toContain("14 Des 2026 · 07.00–10.30 WIB");
    expect(html).toContain("9 Des 2026 · 08.30–11.30 WIB");
    expect(html).toContain("Lokasi: Gang 1 sampai Gang 3");
    expect(html).toContain("Warga dimohon membawa peralatan kebersihan.");
    expect(html.indexOf("Pengumuman Warga")).toBeLessThan(
      html.indexOf("Transparansi Kas"),
    );
    expect(html).not.toContain("Draf Bapak Rahasia");
    expect(html).not.toContain("Draf Ibu Rahasia");
    expect(html).not.toContain("Kegiatan Batal Terbit");
    expect(html).not.toContain("Kegiatan Arsip Rahasia");
    expect(html).not.toContain("Rahasia alasan arsip");
    expect(html).not.toContain(adminBapakUsername);
  });

  it("menyembunyikan pengumuman saat ada lebih dari satu RT", async () => {
    await createOrganizationFixture(connection.db, {
      orgName: "RT Publik Kedua",
      slug: `rt-publik-kedua-${randomUUID().slice(0, 8)}`,
      rt: "032",
      rw: "004",
      admin: {
        name: "Admin Kedua",
        username: `admin-kedua-${randomUUID().slice(0, 8)}`,
      },
    });

    await expect(getPublicAnnouncements()).resolves.toEqual({
      status: "ambiguous",
    });
  });
});
