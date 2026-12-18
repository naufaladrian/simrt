import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { setDatabaseForTests, type DatabaseConnection } from "@/db";
import {
  activities,
  cashCategories,
  cashTransactions,
  groups,
  residents,
  rolePermissions,
  roles,
  users,
} from "@/db/schema";
import { getSessionPermissions, type Permission } from "@/lib/permissions";
import { groupScoped, scoped } from "@/lib/scope";
import { getSession, insertSession } from "@/lib/session";
import * as kegiatanQueries from "@/modules/kegiatan/queries";
import { buildCashTracking } from "@/modules/keuangan/tracking";
import { requireTestDatabase } from "@/test/db";
import { createOrganizationFixture } from "@/test/organizations";
import {
  createTemporaryDatabase,
  dropTemporaryDatabase,
} from "@/test/temporary-database";
import * as wargaQueries from "@/modules/warga/queries";
import * as keuanganQueries from "@/modules/keuangan/queries";
import { loadBerandaData } from "./data";

const mocks = vi.hoisted(() => ({
  cookie: { value: "" },
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () =>
      mocks.cookie.value ? { value: mocks.cookie.value } : undefined,
  }),
}));

const testDatabaseUrl = requireTestDatabase();
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

const TODAY = new Date().toLocaleDateString("sv-SE", {
  timeZone: "Asia/Jakarta",
});
const YEAR = Number(TODAY.slice(0, 4));

describeWithDatabase("Beranda", () => {
  let connection: DatabaseConnection;
  let databaseName = "";
  const orgIds: string[] = [];

  let orgAId = "";
  let orgBId = "";
  let groupABapak = "";
  let groupAIbu = "";
  let groupBBapak = "";
  let adminAUserId = "";
  let adminBUserId = "";
  let tokenBapak = "";
  let tokenIbu = "";
  let tokenOrgB = "";
  let tokenEmptyOrg = "";
  let tokenNoAccess = "";
  let tokenWargaOnly = "";

  let residentB1 = "";
  let residentB2 = "";
  let residentI1 = "";
  let residentOrgBArchived = "";

  let txIdsBapak: {
    jan: string;
    febIncome: string;
    febExpense: string;
    febIncomeSecond: string;
    marResident: string;
    marIncome: string;
    cancelled: string;
  };
  let txIdsIbu: { income: string; expense: string };
  let txIdOrgB = "";

  async function createAccount(
    orgId: string,
    groupId: string,
    roleName: string,
    permissions: Permission[] = [],
  ) {
    const scope = groupScoped(orgId, groupId);
    let roleId: string;
    if (permissions.length === 0) {
      const [role] = await connection.db
        .insert(roles)
        .values(
          scope.values(roles, {
            name: `Peran ${randomUUID().slice(0, 8)}`,
            isDefaultAdmin: false,
          }),
        )
        .returning({ id: roles.id });
      roleId = role.id;
    } else {
      const [role] = await connection.db
        .insert(roles)
        .values(
          scope.values(roles, {
            name: `Peran ${randomUUID().slice(0, 8)}`,
            isDefaultAdmin: false,
          }),
        )
        .returning({ id: roles.id });
      await connection.db.insert(rolePermissions).values(
        permissions.map((permission) =>
          scope.values(rolePermissions, {
            roleId: role.id,
            module: permission.module,
            action: permission.action,
          }),
        ),
      );
      roleId = role.id;
    }

    const [user] = await connection.db
      .insert(users)
      .values(
        scope.values(users, {
          roleId,
          name: `Penguji ${roleName}`,
          username: `uji-${randomUUID().slice(0, 12)}`,
          passwordHash: "hash-fiktif",
        }),
      )
      .returning({ id: users.id });
    const session = await insertSession(connection.db, user.id, orgId);
    return { token: session.token, userId: user.id };
  }

  async function getDefaultRoleId(
    orgId: string,
    groupId: string,
    name: string,
  ) {
    const [role] = await connection.db
      .select({ id: roles.id })
      .from(roles)
      .where(groupScoped(orgId, groupId).where(roles, eq(roles.name, name)));
    if (!role) throw new Error("Peran bawaan tidak ditemukan.");
    return role.id;
  }

  async function seed() {
    const first = await createOrganizationFixture(connection.db, {
      orgName: "RT Beranda A",
      slug: `rt-beranda-a-${randomUUID().slice(0, 8)}`,
      rt: "101",
      rw: "102",
      admin: {
        name: "Admin Bapak A",
        username: `beranda-a-${randomUUID().slice(0, 8)}`,
      },
    });
    const second = await createOrganizationFixture(connection.db, {
      orgName: "RT Beranda B",
      slug: `rt-beranda-b-${randomUUID().slice(0, 8)}`,
      rt: "201",
      rw: "202",
      admin: {
        name: "Admin Bapak B",
        username: `beranda-b-${randomUUID().slice(0, 8)}`,
      },
    });
    const third = await createOrganizationFixture(connection.db, {
      orgName: "RT Beranda Kosong",
      slug: `rt-beranda-c-${randomUUID().slice(0, 8)}`,
      rt: "301",
      rw: "302",
      admin: {
        name: "Admin Kosong",
        username: `beranda-c-${randomUUID().slice(0, 8)}`,
      },
    });

    orgIds.push(first.orgId, second.orgId, third.orgId);
    orgAId = first.orgId;
    orgBId = second.orgId;
    adminAUserId = first.adminUserId;
    adminBUserId = second.adminUserId;
    tokenBapak = first.sessionToken;
    tokenOrgB = second.sessionToken;
    tokenEmptyOrg = third.sessionToken;

    const groupsA = await connection.db
      .select({ id: groups.id, type: groups.type })
      .from(groups)
      .where(scoped(orgAId).where(groups));
    const groupsB = await connection.db
      .select({ id: groups.id, type: groups.type })
      .from(groups)
      .where(scoped(orgBId).where(groups));
    groupABapak = groupsA.find((group) => group.type === "bapak")!.id;
    groupAIbu = groupsA.find((group) => group.type === "ibu")!.id;
    groupBBapak = groupsB.find((group) => group.type === "bapak")!.id;

    const ibuAdminRoleId = await getDefaultRoleId(
      orgAId,
      groupAIbu,
      "Super Admin",
    );
    const [ibuUser] = await connection.db
      .insert(users)
      .values(
        groupScoped(orgAId, groupAIbu).values(users, {
          roleId: ibuAdminRoleId,
          name: "Admin Ibu A",
          username: `beranda-ibu-${randomUUID().slice(0, 8)}`,
          passwordHash: "hash-fiktif",
        }),
      )
      .returning({ id: users.id });
    tokenIbu = (await insertSession(connection.db, ibuUser.id, orgAId)).token;

    const noAccess = await createAccount(
      orgAId,
      groupABapak,
      "Tanpa Akses",
    );
    tokenNoAccess = noAccess.token;
    const wargaOnly = await createAccount(
      orgAId,
      groupABapak,
      "Hanya Warga",
      [{ module: "warga", action: "lihat" }],
    );
    tokenWargaOnly = wargaOnly.token;

    const bapakScope = groupScoped(orgAId, groupABapak);
    const ibusScope = groupScoped(orgAId, groupAIbu);
    const orgBScope = groupScoped(orgBId, groupBBapak);

    const [bapakKas] = await connection.db
      .insert(cashCategories)
      .values(
        bapakScope.values(cashCategories, {
          type: "kas_rutin" as const,
          name: "Iuran Kas Bapak",
          metadata: { duesStartMonth: `${YEAR}-01` },
        }),
      )
      .returning({ id: cashCategories.id });
    const [bapakIncome] = await connection.db
      .insert(cashCategories)
      .values(
        bapakScope.values(cashCategories, {
          type: "income" as const,
          name: "Donasi Bapak",
        }),
      )
      .returning({ id: cashCategories.id });
    const [bapakExpense] = await connection.db
      .insert(cashCategories)
      .values(
        bapakScope.values(cashCategories, {
          type: "expense" as const,
          name: "Kebersihan Bapak",
        }),
      )
      .returning({ id: cashCategories.id });

    const [ibuKas] = await connection.db
      .insert(cashCategories)
      .values(
        ibusScope.values(cashCategories, {
          type: "kas_rutin" as const,
          name: "Iuran Kas Ibu",
          metadata: { duesStartMonth: `${YEAR}-01` },
        }),
      )
      .returning({ id: cashCategories.id });
    const [ibuExpense] = await connection.db
      .insert(cashCategories)
      .values(
        ibusScope.values(cashCategories, {
          type: "expense" as const,
          name: "Konsumsi Ibu",
        }),
      )
      .returning({ id: cashCategories.id });

    const [orgBKas] = await connection.db
      .insert(cashCategories)
      .values(
        orgBScope.values(cashCategories, {
          type: "kas_rutin" as const,
          name: "Iuran RT Lain",
          metadata: { duesStartMonth: `${YEAR}-01` },
        }),
      )
      .returning({ id: cashCategories.id });
    const [orgBIncome] = await connection.db
      .insert(cashCategories)
      .values(
        orgBScope.values(cashCategories, {
          type: "income" as const,
          name: "Donasi RT Lain",
        }),
      )
      .returning({ id: cashCategories.id });

    const residentsInserted = await connection.db
      .insert(residents)
      .values([
        bapakScope.values(residents, {
          name: "Budi Bapak",
          age: 40,
          address: "Gang Bapak 1",
        }),
        bapakScope.values(residents, {
          name: "Bambang Bapak",
          age: 35,
          address: "Gang Bapak 2",
        }),
        bapakScope.values(residents, {
          name: "Bayu Arsip",
          age: 50,
          address: "Gang Bapak 3",
          archivedAt: new Date(),
          archiveReason: "Pindah rumah.",
        }),
        ibusScope.values(residents, {
          name: "Siti Ibu",
          age: 38,
          address: "Gang Ibu 1",
        }),
        orgBScope.values(residents, {
          name: "Warga RT Lain",
          age: 45,
          address: "Gang Lain 1",
        }),
        orgBScope.values(residents, {
          name: "Warga RT Lain Arsip",
          age: 46,
          address: "Gang Lain 2",
          archivedAt: new Date(),
          archiveReason: "Pindah.",
        }),
      ])
      .returning({ id: residents.id, name: residents.name });
    const byName = new Map(
      residentsInserted.map((resident) => [resident.name, resident.id]),
    );
    residentB1 = byName.get("Budi Bapak")!;
    residentB2 = byName.get("Bambang Bapak")!;
    residentI1 = byName.get("Siti Ibu")!;
    residentOrgBArchived = byName.get("Warga RT Lain Arsip")!;

    const transactions = await connection.db
      .insert(cashTransactions)
      .values([
        bapakScope.values(cashTransactions, {
          type: "kas_rutin" as const,
          categoryId: bapakKas.id,
          residentId: residentB1,
          amount: 50000,
          transactionDate: `${YEAR}-01-10`,
          periodMonth: `${YEAR}-01-01`,
          description: "Iuran Januari Budi",
          createdBy: adminAUserId,
          createdAt: new Date(`${YEAR}-01-10T01:00:00Z`),
        }),
        bapakScope.values(cashTransactions, {
          type: "kas_rutin" as const,
          categoryId: bapakKas.id,
          residentId: residentB2,
          amount: 50000,
          transactionDate: `${YEAR}-03-10`,
          periodMonth: `${YEAR}-03-01`,
          description: "Iuran Maret Bambang",
          createdBy: adminAUserId,
          createdAt: new Date(`${YEAR}-03-10T01:00:00Z`),
        }),
        bapakScope.values(cashTransactions, {
          type: "income" as const,
          categoryId: bapakIncome.id,
          residentId: null,
          amount: 100000,
          transactionDate: `${YEAR}-02-01`,
          periodMonth: null,
          description: "Donasi warga",
          createdBy: adminAUserId,
          createdAt: new Date(`${YEAR}-02-01T01:00:00Z`),
        }),
        bapakScope.values(cashTransactions, {
          type: "income" as const,
          categoryId: bapakIncome.id,
          residentId: null,
          amount: 25000,
          transactionDate: `${YEAR}-03-10`,
          periodMonth: null,
          description: "Donasi kedua",
          createdBy: adminAUserId,
          createdAt: new Date(`${YEAR}-03-10T02:00:00Z`),
        }),
        bapakScope.values(cashTransactions, {
          type: "income" as const,
          categoryId: bapakIncome.id,
          residentId: null,
          amount: 15000,
          transactionDate: `${YEAR}-02-01`,
          periodMonth: null,
          description: "Donasi tambahan",
          createdBy: adminAUserId,
          createdAt: new Date(`${YEAR}-02-01T02:00:00Z`),
        }),
        bapakScope.values(cashTransactions, {
          type: "expense" as const,
          categoryId: bapakExpense.id,
          residentId: null,
          amount: 30000,
          transactionDate: `${YEAR}-02-15`,
          periodMonth: null,
          description: "Beli alat kebersihan",
          createdBy: adminAUserId,
          createdAt: new Date(`${YEAR}-02-15T01:00:00Z`),
        }),
        bapakScope.values(cashTransactions, {
          type: "kas_rutin" as const,
          categoryId: bapakKas.id,
          residentId: residentB1,
          amount: 70000,
          transactionDate: `${YEAR}-03-20`,
          periodMonth: `${YEAR}-03-01`,
          description: "Iuran batal",
          createdBy: adminAUserId,
          cancelledAt: new Date(),
          cancelledBy: adminAUserId,
          cancelReason: "Salah catat.",
        }),
        ibusScope.values(cashTransactions, {
          type: "kas_rutin" as const,
          categoryId: ibuKas.id,
          residentId: residentI1,
          amount: 40000,
          transactionDate: `${YEAR}-01-15`,
          periodMonth: `${YEAR}-01-01`,
          description: "Iuran Ibu Januari",
          createdBy: ibuUser.id,
        }),
        ibusScope.values(cashTransactions, {
          type: "expense" as const,
          categoryId: ibuExpense.id,
          residentId: null,
          amount: 10000,
          transactionDate: `${YEAR}-02-10`,
          periodMonth: null,
          description: "Konsumsi rapat ibu",
          createdBy: ibuUser.id,
        }),
        orgBScope.values(cashTransactions, {
          type: "kas_rutin" as const,
          categoryId: orgBKas.id,
          residentId: residentOrgBArchived,
          amount: 20000,
          transactionDate: `${YEAR}-01-05`,
          periodMonth: `${YEAR}-01-01`,
          description: "Iuran warga arsip",
          createdBy: adminBUserId,
        }),
        orgBScope.values(cashTransactions, {
          type: "income" as const,
          categoryId: orgBIncome.id,
          residentId: null,
          amount: 900000,
          transactionDate: `${YEAR}-01-05`,
          periodMonth: null,
          description: "Donasi RT B",
          createdBy: adminBUserId,
        }),
      ])
      .returning({ id: cashTransactions.id, description: cashTransactions.description });
    const txByDesc = new Map(
      transactions.map((transaction) => [transaction.description, transaction.id]),
    );
    txIdsBapak = {
      jan: txByDesc.get("Iuran Januari Budi")!,
      marResident: txByDesc.get("Iuran Maret Bambang")!,
      febIncome: txByDesc.get("Donasi warga")!,
      marIncome: txByDesc.get("Donasi kedua")!,
      febIncomeSecond: txByDesc.get("Donasi tambahan")!,
      febExpense: txByDesc.get("Beli alat kebersihan")!,
      cancelled: txByDesc.get("Iuran batal")!,
    };
    txIdsIbu = {
      income: txByDesc.get("Iuran Ibu Januari")!,
      expense: txByDesc.get("Konsumsi rapat ibu")!,
    };
    txIdOrgB = txByDesc.get("Donasi RT B")!;

    const day = 24 * 60 * 60 * 1000;
    const now = Date.now();
    const activityValues = [
      ["Agenda Terdekat", 1 * day, null],
      ["Agenda Kedua", 2 * day, new Date()],
      ["Agenda Ketiga", 3 * day, null],
      ["Agenda Keempat", 4 * day, new Date()],
      ["Agenda Lewat", -2 * day, new Date()],
      ["Agenda Arsip", 1 * day, new Date()],
    ] as const;

    await connection.db.insert(activities).values(
      activityValues.map(([title, offset, publishedAt]) =>
        bapakScope.values(activities, {
          title,
          description: `Deskripsi ${title}`,
          location: "Balai warga",
          startsAt: new Date(now + offset),
          endsAt: new Date(now + offset + 2 * 60 * 60 * 1000),
          publishedAt,
          createdBy: adminAUserId,
          archivedAt: title === "Agenda Arsip" ? new Date() : null,
          archiveReason: title === "Agenda Arsip" ? "Dibatalkan." : null,
        }),
      ),
    );

    await connection.db.insert(activities).values(
      ibusScope.values(activities, {
        title: "Agenda Ibu",
        description: "Kegiatan kelompok ibu.",
        location: "Rumah Bu RT",
        startsAt: new Date(now + day),
        endsAt: new Date(now + day + 60 * 60 * 1000),
        publishedAt: new Date(),
        createdBy: ibuUser.id,
      }),
    );

    await connection.db.insert(activities).values(
      orgBScope.values(activities, {
        title: "Agenda RT Lain",
        description: "Kegiatan RT lain.",
        location: "Balai RT Lain",
        startsAt: new Date(now + day),
        endsAt: new Date(now + day + 2 * 60 * 60 * 1000),
        publishedAt: new Date(),
        createdBy: adminBUserId,
      }),
    );
  }

  beforeAll(async () => {
    const temporary = await createTemporaryDatabase(
      testDatabaseUrl as string,
      "simrt_beranda",
    );
    connection = temporary.connection;
    databaseName = temporary.databaseName;
    setDatabaseForTests(connection);
    await seed();
  });

  afterAll(async () => {
    if (!connection) return;
    setDatabaseForTests(undefined);
    await connection.pool.end();
    await dropTemporaryDatabase(testDatabaseUrl as string, databaseName);
  });

  async function loadFor(token: string) {
    mocks.cookie.value = token;
    const session = await getSession();
    if (!session) throw new Error("Sesi uji tidak ditemukan.");
    const permissions = await getSessionPermissions(session);
    if (!permissions) throw new Error("Izin uji tidak ditemukan.");
    return loadBerandaData(permissions);
  }

  it("menampilkan data kelompok Bapak dan Ibu dalam RT yang sama secara terpisah", async () => {
    const bapak = await loadFor(tokenBapak);
    expect(bapak.warga).toEqual({
      allowed: true,
      activeCount: { ok: true, data: 2 },
    });
    if (!bapak.keuangan.allowed) throw new Error("Keuangan harus diizinkan.");
    expect(bapak.keuangan.summary).toMatchObject({
      ok: true,
      data: {
        balance: 50000 + 100000 + 25000 + 15000 - 30000 + 50000,
        transactionCount: 6,
      },
    });
    if (!bapak.keuangan.recentTransactions.ok) {
      throw new Error("Transaksi terbaru harus berhasil dimuat.");
    }
    expect(
      bapak.keuangan.recentTransactions.data.map((transaction) => transaction.id),
    ).toEqual([
      txIdsBapak.marIncome,
      txIdsBapak.marResident,
      txIdsBapak.febExpense,
      txIdsBapak.febIncomeSecond,
      txIdsBapak.febIncome,
    ]);
    expect(bapak.keuangan.recentTransactions.data).toHaveLength(5);
    expect(
      bapak.keuangan.recentTransactions.data.some(
        (transaction) => transaction.id === txIdsBapak.cancelled,
      ),
    ).toBe(false);

    const expectedTracking = buildCashTracking({
      year: YEAR,
      today: TODAY,
      startMonth: `${YEAR}-01`,
      residents: [
        { id: residentB1, name: "Budi Bapak", address: "Gang Bapak 1" },
        { id: residentB2, name: "Bambang Bapak", address: "Gang Bapak 2" },
      ],
      transactions: [
        {
          residentId: residentB1,
          amount: 50000,
          transactionDate: `${YEAR}-01-10`,
          periodMonth: `${YEAR}-01-01`,
          cancelledAt: null,
        },
        {
          residentId: residentB2,
          amount: 50000,
          transactionDate: `${YEAR}-03-10`,
          periodMonth: `${YEAR}-03-01`,
          cancelledAt: null,
        },
      ],
    });
    expect(bapak.keuangan.dues).toEqual({
      ok: true,
      data: {
        year: YEAR,
        residentCount: 2,
        arrearsCount: expectedTracking.arrearsCount,
        arrearsAmount: expectedTracking.rows.reduce(
          (total, row) => total + row.arrears * expectedTracking.nominal,
          0,
        ),
        startMonth: `${YEAR}-01`,
      },
    });

    if (!bapak.kegiatan.allowed) throw new Error("Kegiatan harus diizinkan.");
    if (!bapak.kegiatan.upcoming.ok) {
      throw new Error("Agenda mendatang harus berhasil dimuat.");
    }
    expect(
      bapak.kegiatan.upcoming.data.map((activity) => activity.title),
    ).toEqual(["Agenda Terdekat", "Agenda Kedua", "Agenda Ketiga"]);

    const ibu = await loadFor(tokenIbu);
    expect(ibu.warga).toEqual({
      allowed: true,
      activeCount: { ok: true, data: 1 },
    });
    if (!ibu.keuangan.allowed) throw new Error("Keuangan harus diizinkan.");
    expect(ibu.keuangan.summary).toMatchObject({
      ok: true,
      data: { balance: 30000, transactionCount: 2 },
    });
    if (!ibu.keuangan.recentTransactions.ok) {
      throw new Error("Transaksi ibu harus berhasil dimuat.");
    }
    expect(
      ibu.keuangan.recentTransactions.data.map((transaction) => transaction.id),
    ).toEqual([txIdsIbu.expense, txIdsIbu.income]);
    if (!ibu.kegiatan.allowed || !ibu.kegiatan.upcoming.ok) {
      throw new Error("Agenda ibu harus berhasil dimuat.");
    }
    expect(ibu.kegiatan.upcoming.data.map((activity) => activity.title)).toEqual(
      ["Agenda Ibu"],
    );
  });

  it("mengisolasi data antar-RT dan menampilkan keadaan kosong untuk kelompok tanpa data", async () => {
    const orgB = await loadFor(tokenOrgB);
    expect(orgB.warga).toEqual({
      allowed: true,
      activeCount: { ok: true, data: 1 },
    });
    if (!orgB.keuangan.allowed) throw new Error("Keuangan harus diizinkan.");
    expect(orgB.keuangan.summary).toMatchObject({
      ok: true,
      data: { balance: 920000, transactionCount: 2 },
    });
    if (!orgB.keuangan.recentTransactions.ok) {
      throw new Error("Transaksi RT B harus berhasil dimuat.");
    }
    expect(
      orgB.keuangan.recentTransactions.data.map((transaction) => transaction.id),
    ).toContain(txIdOrgB);
    expect(
      orgB.keuangan.recentTransactions.data.map((transaction) => transaction.id),
    ).not.toContain(txIdsBapak.marIncome);
    if (!orgB.kegiatan.allowed || !orgB.kegiatan.upcoming.ok) {
      throw new Error("Agenda RT B harus berhasil dimuat.");
    }
    expect(
      orgB.kegiatan.upcoming.data.map((activity) => activity.title),
    ).toEqual(["Agenda RT Lain"]);

    const empty = await loadFor(tokenEmptyOrg);
    expect(empty.warga).toEqual({
      allowed: true,
      activeCount: { ok: true, data: 0 },
    });
    if (!empty.keuangan.allowed) throw new Error("Keuangan harus diizinkan.");
    expect(empty.keuangan.summary).toEqual({
      ok: true,
      data: {
        totalKasRutin: 0,
        totalIncome: 0,
        totalExpense: 0,
        totalIn: 0,
        totalOut: 0,
        balance: 0,
        transactionCount: 0,
      },
    });
    expect(empty.keuangan.recentTransactions).toEqual({ ok: true, data: [] });
    expect(empty.keuangan.dues).toEqual({
      ok: true,
      data: {
        year: YEAR,
        residentCount: 0,
        arrearsCount: 0,
        arrearsAmount: 0,
        startMonth: null,
      },
    });
    expect(empty.kegiatan).toEqual({
      allowed: true,
      upcoming: { ok: true, data: [] },
    });
  });

  it("tidak menjalankan query modul tanpa izin dan hanya mengembalikan data yang diizinkan", async () => {
    const wargaSpy = vi.spyOn(wargaQueries, "getActiveResidentCount");
    const summarySpy = vi.spyOn(keuanganQueries, "getCashSummary");
    const recentSpy = vi.spyOn(keuanganQueries, "listRecentCashTransactions");
    const duesSpy = vi.spyOn(keuanganQueries, "getCashDuesSummary");
    const upcomingSpy = vi.spyOn(kegiatanQueries, "listUpcomingActivities");

    try {
      const noAccess = await loadFor(tokenNoAccess);
      expect(noAccess).toEqual({
        warga: { allowed: false },
        keuangan: { allowed: false },
        kegiatan: { allowed: false },
      });
      expect(wargaSpy).not.toHaveBeenCalled();
      expect(summarySpy).not.toHaveBeenCalled();
      expect(recentSpy).not.toHaveBeenCalled();
      expect(duesSpy).not.toHaveBeenCalled();
      expect(upcomingSpy).not.toHaveBeenCalled();

      const wargaOnly = await loadFor(tokenWargaOnly);
      expect(wargaOnly.warga).toEqual({
        allowed: true,
        activeCount: { ok: true, data: 2 },
      });
      expect(wargaOnly.keuangan).toEqual({ allowed: false });
      expect(wargaOnly.kegiatan).toEqual({ allowed: false });
      expect(wargaSpy).toHaveBeenCalledTimes(1);
      expect(summarySpy).not.toHaveBeenCalled();
      expect(recentSpy).not.toHaveBeenCalled();
      expect(duesSpy).not.toHaveBeenCalled();
      expect(upcomingSpy).not.toHaveBeenCalled();
    } finally {
      wargaSpy.mockRestore();
      summarySpy.mockRestore();
      recentSpy.mockRestore();
      duesSpy.mockRestore();
      upcomingSpy.mockRestore();
    }
  });

  it("menolak query langsung tanpa izin lihat modul", async () => {
    mocks.cookie.value = tokenWargaOnly;
    const forbidden = { ok: false, code: "FORBIDDEN" };
    await expect(keuanganQueries.getCashSummary({})).resolves.toMatchObject(
      forbidden,
    );
    await expect(
      keuanganQueries.listRecentCashTransactions({}),
    ).resolves.toMatchObject(forbidden);
    await expect(
      keuanganQueries.getCashDuesSummary({}),
    ).resolves.toMatchObject(forbidden);
    await expect(
      kegiatanQueries.listUpcomingActivities({}),
    ).resolves.toMatchObject(forbidden);
    await expect(
      wargaQueries.getActiveResidentCount({}),
    ).resolves.toMatchObject({ ok: true, data: 2 });
  });
});
