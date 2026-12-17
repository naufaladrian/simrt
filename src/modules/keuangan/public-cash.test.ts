import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { setDatabaseForTests, type DatabaseConnection } from "@/db";
import { createDatabase } from "@/db/client";
import {
  cashCategories,
  groups,
  residents,
} from "@/db/schema";
import type { ActionResult } from "@/lib/errors";
import { groupScoped, scoped } from "@/lib/scope";
import { registerOrganization } from "@/modules/auth/register";
import { requireTestDatabase } from "@/test/db";
import { createOrganizationFixture } from "@/test/organizations";
import { cancelCashTransaction, createCashTransaction } from "./actions";
import { PublicPortal } from "./components/public-cash-portal";
import {
  getCashSummary,
  getLastTwelveMonths,
  getPublicCashPortal,
} from "./queries";
import type { CashTransactionType } from "./schema";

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
const PASSWORD = "KataSandi123";

function readResult<T>(result: ActionResult<T>): T {
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

function monthBefore(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 2, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

async function createTemporaryDatabase(baseUrl: string) {
  const databaseName = `simrt_public_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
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

  return { connection, databaseName };
}

async function dropTemporaryDatabase(baseUrl: string, databaseName: string) {
  const admin = new Client({ connectionString: baseUrl });
  await admin.connect();

  try {
    await admin.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
  } finally {
    await admin.end();
  }
}

describeWithDatabase("ringkasan kas publik", () => {
  let connection: DatabaseConnection;
  let databaseName: string;

  let orgAId = "";
  let tokenAdminA = "";
  let groupBapakId = "";
  let groupIbuId = "";
  let incomeCategoryId = "";

  const residentNames: string[] = [];
  const descriptions: string[] = [];
  const cancelReasons: string[] = [];
  const categoryNames: string[] = [];

  async function addResident(groupId: string, name: string) {
    const [row] = await connection.db
      .insert(residents)
      .values(
        groupScoped(orgAId, groupId).values(residents, {
          name,
          age: 40,
          address: "Alamat rahasia warga",
        }),
      )
      .returning({ id: residents.id });
    residentNames.push(name);
    return row.id;
  }

  async function addCategory(
    groupId: string,
    type: CashTransactionType,
    name: string,
  ) {
    const [row] = await connection.db
      .insert(cashCategories)
      .values(groupScoped(orgAId, groupId).values(cashCategories, { type, name }))
      .returning({ id: cashCategories.id });
    categoryNames.push(name);
    return row.id;
  }

  beforeAll(async () => {
    const temporary = await createTemporaryDatabase(testDatabaseUrl as string);
    connection = temporary.connection;
    databaseName = temporary.databaseName;
    setDatabaseForTests(connection);
  });

  beforeEach(() => {
    mocks.cookie.value = tokenAdminA;
    mocks.revalidatePath.mockClear();
  });

  afterAll(async () => {
    if (!connection) return;
    setDatabaseForTests(undefined);
    await connection.pool.end();
    await dropTemporaryDatabase(testDatabaseUrl as string, databaseName);
  });

  it("menampilkan state kosong sebelum ada RT", async () => {
    await expect(getPublicCashPortal()).resolves.toEqual({ status: "empty" });

    const html = renderToStaticMarkup(
      createElement(PublicPortal, { state: { status: "empty" } }),
    );
    expect(html).toContain("RT belum terdaftar");
    expect(html).toContain('href="/daftar"');
    expect(html).toContain("Daftarkan RT");
  });

  it("mengagregasi kas kedua kelompok tanpa membocorkan data sensitif", async () => {
    const registered = readResult(
      await registerOrganization({
        orgName: "RT Publik Uji",
        rt: "012",
        rw: "003",
        kelurahan: "Kelurahan Uji",
        kecamatan: "Kecamatan Uji",
        kota: "Kota Uji",
        admin: {
          name: "Admin Publik",
          username: `admin-publik-${randomUUID().slice(0, 8)}`,
          password: PASSWORD,
        },
      }),
    );

    orgAId = registered.orgId;
    tokenAdminA = registered.sessionToken;
    mocks.cookie.value = tokenAdminA;

    const groupRows = await connection.db
      .select({ id: groups.id, type: groups.type, name: groups.name })
      .from(groups)
      .where(scoped(orgAId).where(groups));
    groupBapakId = groupRows.find((row) => row.type === "bapak")!.id;
    groupIbuId = groupRows.find((row) => row.type === "ibu")!.id;

    const today = new Date().toLocaleDateString("sv-SE", {
      timeZone: "Asia/Jakarta",
    });
    const months = getLastTwelveMonths(today);
    const currentMonth = months[0];
    const previousMonth = months[1];
    const oldestMonth = months[11];
    const olderMonth = monthBefore(oldestMonth);

    const residentName = `Warga Rahasia ${randomUUID().slice(0, 6)}`;
    const residentId = await addResident(groupBapakId, residentName);
    await addResident(groupIbuId, "Warga Ibu Alternatif");

    const kasCategoryId = await addCategory(
      groupBapakId,
      "kas_rutin",
      "Kategori Kas Rahasia",
    );
    incomeCategoryId = await addCategory(
      groupBapakId,
      "income",
      "Kategori Masuk Rahasia",
    );
    const expenseCategoryId = await addCategory(
      groupBapakId,
      "expense",
      "Kategori Keluar Rahasia",
    );

    async function createTransaction(input: Record<string, unknown>) {
      mocks.cookie.value = tokenAdminA;
      return createCashTransaction(input);
    }

    readResult(
      await createTransaction({
        type: "kas_rutin",
        categoryId: kasCategoryId,
        residentId,
        amount: 100000,
        transactionDate: `${currentMonth}-10`,
        description: descriptions[0] ?? (descriptions[0] = "Catatan rahasia kas"),
      }),
    );
    readResult(
      await createTransaction({
        type: "income",
        categoryId: incomeCategoryId,
        amount: 50000,
        transactionDate: `${currentMonth}-11`,
        description: descriptions[1] ?? (descriptions[1] = "Catatan rahasia masuk"),
      }),
    );
    readResult(
      await createTransaction({
        type: "expense",
        categoryId: expenseCategoryId,
        amount: 30000,
        transactionDate: `${currentMonth}-12`,
        description: descriptions[2] ?? (descriptions[2] = "Catatan rahasia keluar"),
      }),
    );
    readResult(
      await createTransaction({
        type: "kas_rutin",
        categoryId: kasCategoryId,
        residentId,
        amount: 20000,
        transactionDate: `${previousMonth}-09`,
        description: descriptions[3] ?? (descriptions[3] = "Iuran bulan lalu"),
      }),
    );
    readResult(
      await createTransaction({
        type: "expense",
        categoryId: expenseCategoryId,
        amount: 10000,
        transactionDate: `${olderMonth}-08`,
        description: descriptions[4] ?? (descriptions[4] = "Pengeluaran lama"),
      }),
    );

    const cancelledIncome = readResult(
      await createTransaction({
        type: "income",
        categoryId: incomeCategoryId,
        amount: 999999,
        transactionDate: `${currentMonth}-13`,
        description: "Pemasukan dibatalkan",
      }),
    );
    const cancelledExpense = readResult(
      await createTransaction({
        type: "expense",
        categoryId: expenseCategoryId,
        amount: 888888,
        transactionDate: `${currentMonth}-14`,
        description: "Pengeluaran dibatalkan",
      }),
    );

    for (const [transaction, reason] of [
      [cancelledIncome, "Alasan batal rahasia satu"],
      [cancelledExpense, "Alasan batal rahasia dua"],
    ] as const) {
      cancelReasons.push(reason);
      mocks.cookie.value = tokenAdminA;
      readResult(
        await cancelCashTransaction({ id: transaction.id, reason }),
      );
    }

    const internalSummary = readResult(await getCashSummary({}));

    // Kedua kelompok selalu tampil di halaman publik tanpa pengaturan tambahan.
    mocks.cookie.value = "";
    const portal = await getPublicCashPortal();
    expect(portal.status).toBe("ready");
    if (portal.status !== "ready") return;

    expect(portal.organization).toEqual({
      name: "RT Publik Uji",
      rt: "012",
      rw: "003",
      kelurahanDesa: "Kelurahan Uji",
      kecamatan: "Kecamatan Uji",
      kotaKabupaten: "Kota Uji",
    });

    expect(portal.groups).toHaveLength(2);
    expect(portal.groups.map((group) => group.groupName)).toEqual([
      "Bapak-bapak",
      "Ibu-ibu",
    ]);
    const bapak = portal.groups.find(
      (group) => group.groupName === "Bapak-bapak",
    );
    const ibu = portal.groups.find((group) => group.groupName === "Ibu-ibu");

    expect(bapak).toMatchObject({
      groupName: "Bapak-bapak",
      balance: 130000,
      totalIncome: 170000,
      totalExpense: 40000,
      transactionCount: 5,
    });
    expect(bapak?.balance).toBe(internalSummary.balance);
    expect(bapak?.totalIncome).toBe(internalSummary.totalIn);
    expect(bapak?.totalExpense).toBe(internalSummary.totalOut);
    expect(bapak?.monthly.map((month) => month.month)).toEqual(months);
    expect(bapak?.monthly.find((month) => month.month === currentMonth)).toEqual({
      month: currentMonth,
      totalIn: 150000,
      totalOut: 30000,
    });
    expect(bapak?.monthly.find((month) => month.month === previousMonth)).toEqual({
      month: previousMonth,
      totalIn: 20000,
      totalOut: 0,
    });
    expect(
      bapak?.monthly.find((month) => month.month === olderMonth),
    ).toBeUndefined();

    expect(ibu).toMatchObject({
      groupName: "Ibu-ibu",
      balance: 0,
      totalIncome: 0,
      totalExpense: 0,
      transactionCount: 0,
    });
    expect(ibu?.monthly).toHaveLength(12);
    expect(ibu?.monthly.every((month) => month.totalIn === 0 && month.totalOut === 0)).toBe(true);

    const serialized = JSON.stringify(portal);
    for (const sensitive of [
      residentName,
      ...descriptions.filter(Boolean),
      ...cancelReasons,
      ...categoryNames,
      "Alamat rahasia warga",
    ]) {
      expect(serialized).not.toContain(sensitive);
    }

    const html = renderToStaticMarkup(
      createElement(PublicPortal, { state: portal }),
    );
    expect(html).toContain("Transparansi Kas");
    expect(html).toContain("Kas Bapak-bapak");
    expect(html).toContain("Kas Ibu-ibu");
    expect(html).toContain("Rp 130.000");
    expect(html).toContain("Rp 0");
    expect(html).not.toContain(residentName);
    expect(html).not.toContain("Catatan rahasia kas");
    expect(html).not.toContain('href="/daftar"');
  });

  it("memperbarui ringkasan publik setelah transaksi dibatalkan", async () => {
    const today = new Date().toLocaleDateString("sv-SE", {
      timeZone: "Asia/Jakarta",
    });
    const currentMonth = today.slice(0, 7);

    mocks.cookie.value = tokenAdminA;
    const extraIncome = readResult(
      await createCashTransaction({
        type: "income",
        categoryId: incomeCategoryId,
        amount: 75000,
        transactionDate: `${currentMonth}-15`,
        description: "Pemasukan sementara",
      }),
    );

    const beforeCancel = await getPublicCashPortal();
    expect(beforeCancel.status).toBe("ready");
    if (beforeCancel.status !== "ready") return;
    expect(
      beforeCancel.groups.find((group) => group.groupName === "Bapak-bapak"),
    ).toMatchObject({ balance: 205000, totalIncome: 245000 });

    mocks.cookie.value = tokenAdminA;
    readResult(
      await cancelCashTransaction({
        id: extraIncome.id,
        reason: "Dibatalkan setelah dicek",
      }),
    );

    const afterCancel = await getPublicCashPortal();
    expect(afterCancel.status).toBe("ready");
    if (afterCancel.status !== "ready") return;
    expect(
      afterCancel.groups.find((group) => group.groupName === "Bapak-bapak"),
    ).toMatchObject({
      balance: 130000,
      totalIncome: 170000,
      totalExpense: 40000,
      transactionCount: 5,
    });
  });

  it("menampilkan state tidak dapat ditentukan saat lebih dari satu RT", async () => {
    const registeredB = await createOrganizationFixture(connection.db, {
      orgName: "RT Lain Uji",
      slug: `rt-lain-uji-${randomUUID().slice(0, 8)}`,
      rt: "099",
      rw: "098",
      admin: {
        name: "Admin Lain",
        username: `admin-lain-${randomUUID().slice(0, 8)}`,
      },
    });

    mocks.cookie.value = registeredB.sessionToken;
    await expect(getPublicCashPortal()).resolves.toEqual({
      status: "ambiguous",
    });

    const html = renderToStaticMarkup(
      createElement(PublicPortal, { state: { status: "ambiguous" } }),
    );
    expect(html).toContain("Halaman publik tidak dapat ditentukan");
    expect(html).not.toContain("RT Publik Uji");
    expect(html).not.toContain("RT Lain Uji");
    expect(html).not.toContain('href="/daftar"');
  });
});
