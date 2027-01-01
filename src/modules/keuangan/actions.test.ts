import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { setDatabaseForTests, type DatabaseConnection } from "@/db";
import { createDatabase } from "@/db/client";
import {
  auditLogs,
  cashCategories,
  cashTransactions,
  groups,
  organizations,
  residents,
  rolePermissions,
  roles,
  sessions,
  users,
} from "@/db/schema";
import type { ActionResult } from "@/lib/errors";
import { groupScoped, scoped } from "@/lib/scope";
import { insertSession } from "@/lib/session";
import { requireTestDatabase } from "@/test/db";
import { createOrganizationFixture } from "@/test/organizations";
import { parseCsv, readXlsx } from "@/test/spreadsheet";
import {
  archiveCashCategory,
  cancelCashTransaction,
  createCashCategory,
  createCashTransaction,
  exportCashReportCsv,
  exportCashReportXlsx,
  loadTrackingPage,
  updateCashCategory,
} from "./actions";
import {
  getCashOrganizationName,
  getCashReport,
  getCashSummary,
  getTransaction,
  listActiveResidents,
  listCashCategories,
  listResidentOptions,
  listTrackingTransactions,
  listTransactionPage,
  listTransactions,
} from "./queries";
import { buildCashTracking, type TrackingTransaction } from "./tracking";
import type { CashTransactionType } from "./schema";

const { cookie, revalidatePath } = vi.hoisted(() => ({
  cookie: { value: "" },
  revalidatePath: vi.fn(),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (cookie.value ? { value: cookie.value } : undefined),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath }));

const testDatabaseUrl = requireTestDatabase();
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

const categoryNotFound = {
  ok: false,
  code: "CATEGORY_NOT_FOUND",
  error: "Kategori tidak ditemukan atau sudah diarsipkan.",
};
const residentNotFound = {
  ok: false,
  code: "RESIDENT_NOT_FOUND",
  error: "Warga tidak ditemukan atau sudah diarsipkan di kelompok ini.",
};
const transactionNotFound = {
  ok: false,
  code: "NOT_FOUND",
  error: "Transaksi tidak tersedia atau sudah dibatalkan.",
};
const archivedCategoryNotFound = {
  ok: false,
  code: "NOT_FOUND",
  error: "Kategori tidak ditemukan atau sudah diarsipkan.",
};
const forbidden = { ok: false, code: "FORBIDDEN" };

function readResult<T>(result: ActionResult<T>): T {
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

function expectFieldError(result: ActionResult<unknown>, field: string) {
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.code).toBe("VALIDATION");
  expect(result.fieldErrors?.[field]?.length ?? 0).toBeGreaterThan(0);
}

describeWithDatabase("Keuangan: aksi, laporan, isolasi, dan batasan database", () => {
  let connection: DatabaseConnection;
  const orgIds: string[] = [];
  let orgA: string;
  let orgB: string;
  let groupA: string;
  let groupB: string;
  let groupOther: string;
  let adminIdA: string;
  let adminIdB: string;
  let adminNameA: string;
  let tokenA: string;
  let tokenGroupB: string;
  let tokenReader: string;
  let tokenNoAccess: string;
  let tokenOther: string;
  let residentA: { id: string; name: string };
  let residentB: { id: string; name: string };
  let archivedResidentA: { id: string; name: string };
  let residentOther: { id: string; name: string };

  async function register(tag: string) {
    const suffix = randomUUID().slice(0, 8);
    const adminName = `Admin Uji ${tag}`;
    const result = await createOrganizationFixture(connection.db, {
      orgName: `RT Keuangan Uji ${tag} ${suffix}`,
      slug: `rt-keuangan-${tag}-${suffix}`,
      rt: "101",
      rw: "102",
      admin: {
        name: adminName,
        username: `keu-${tag}-${suffix}`,
      },
    });
    orgIds.push(result.orgId);
    return { ...result, adminName };
  }

  async function createAccount(
    orgId: string,
    groupId: string,
    roleName: string,
  ) {
    const scope = groupScoped(orgId, groupId);
    const [role] = await connection.db
      .select({ id: roles.id })
      .from(roles)
      .where(scope.where(roles, eq(roles.name, roleName)))
      .limit(1);
    if (!role) throw new Error(`Peran ${roleName} tidak ditemukan.`);

    const [user] = await connection.db
      .insert(users)
      .values(
        scope.values(users, {
          roleId: role.id,
          name: "Pengurus Uji",
          username: `uji-${randomUUID().slice(0, 10)}`,
          passwordHash: "hash-fiktif",
        }),
      )
      .returning({ id: users.id });
    const session = await insertSession(connection.db, user.id, orgId);
    return { token: session.token, userId: user.id };
  }

  async function createRestrictedAccount(
    orgId: string,
    groupId: string,
    allowExport = false,
  ) {
    const scope = groupScoped(orgId, groupId);
    const [role] = await connection.db
      .insert(roles)
      .values(
        scope.values(roles, {
          name: `Tanpa Izin ${randomUUID().slice(0, 6)}`,
          isDefaultAdmin: false,
        }),
      )
      .returning({ id: roles.id });
    if (allowExport) {
      await connection.db.insert(rolePermissions).values(
        scope.values(rolePermissions, {
          roleId: role.id,
          module: "keuangan" as const,
          action: "ekspor" as const,
        }),
      );
    }
    const [user] = await connection.db
      .insert(users)
      .values(
        scope.values(users, {
          roleId: role.id,
          name: "Pengurus Tanpa Izin",
          username: `tanpa-${randomUUID().slice(0, 10)}`,
          passwordHash: "hash-fiktif",
        }),
      )
      .returning({ id: users.id });
    const session = await insertSession(connection.db, user.id, orgId);
    return { token: session.token, userId: user.id };
  }

  async function addResident(
    orgId: string,
    groupId: string,
    name: string,
    options: { archived?: boolean } = {},
  ) {
    const scope = groupScoped(orgId, groupId);
    const [row] = await connection.db
      .insert(residents)
      .values(
        scope.values(residents, {
          name,
          age: 30,
          address: "Jalan Uji",
          ...(options.archived
            ? { archivedAt: new Date(), archiveReason: "Pindah tempat." }
            : {}),
        }),
      )
      .returning({ id: residents.id, name: residents.name });
    return row;
  }

  async function addCategory(
    orgId: string,
    groupId: string,
    type: CashTransactionType,
    name = `Kategori ${randomUUID().slice(0, 8)}`,
  ) {
    const [row] = await connection.db
      .insert(cashCategories)
      .values(
        groupScoped(orgId, groupId).values(cashCategories, { type, name }),
      )
      .returning({ id: cashCategories.id, name: cashCategories.name });
    return row;
  }

  async function createCategory(
    token: string,
    name: string,
    type: CashTransactionType,
  ) {
    cookie.value = token;
    const data = readResult(await createCashCategory({ name, type }));
    return { id: data.id, name };
  }

  async function createTransaction(
    token: string,
    input: Record<string, unknown>,
  ) {
    cookie.value = token;
    return createCashTransaction(input);
  }

  async function clearTransactions(orgId: string, groupId: string) {
    await connection.db
      .delete(cashTransactions)
      .where(groupScoped(orgId, groupId).where(cashTransactions));
  }

  beforeAll(async () => {
    connection = createDatabase(testDatabaseUrl as string);
    setDatabaseForTests(connection);

    const first = await register("a");
    const second = await register("b");
    orgA = first.orgId;
    orgB = second.orgId;
    adminIdA = first.adminUserId;
    adminIdB = second.adminUserId;
    adminNameA = first.adminName;
    tokenA = first.sessionToken;
    tokenOther = second.sessionToken;

    const groupRowsA = await connection.db
      .select({ id: groups.id, type: groups.type })
      .from(groups)
      .where(scoped(orgA).where(groups));
    groupA = groupRowsA.find((group) => group.type === "bapak")!.id;
    groupB = groupRowsA.find((group) => group.type === "ibu")!.id;

    const groupRowsB = await connection.db
      .select({ id: groups.id, type: groups.type })
      .from(groups)
      .where(scoped(orgB).where(groups));
    groupOther = groupRowsB.find((group) => group.type === "bapak")!.id;

    tokenGroupB = (await createAccount(orgA, groupB, "Bendahara")).token;
    tokenReader = (await createAccount(orgA, groupA, "Sekretaris")).token;
    tokenNoAccess = (await createRestrictedAccount(orgA, groupA)).token;

    residentA = await addResident(orgA, groupA, "Warga Bapak Aktif");
    residentB = await addResident(orgA, groupB, "Warga Ibu Aktif");
    archivedResidentA = await addResident(orgA, groupA, "Warga Bapak Arsip", {
      archived: true,
    });
    residentOther = await addResident(orgB, groupOther, "Warga RT Lain");
  });

  beforeEach(() => {
    cookie.value = tokenA;
    revalidatePath.mockClear();
  });

  afterAll(async () => {
    if (!connection) return;
    const { db, pool } = connection;
    try {
      if (orgIds.length === 0) return;
      await db
        .delete(cashTransactions)
        .where(inArray(cashTransactions.orgId, orgIds));
      await db
        .delete(cashCategories)
        .where(inArray(cashCategories.orgId, orgIds));
      await db.delete(residents).where(inArray(residents.orgId, orgIds));
      await db.delete(auditLogs).where(inArray(auditLogs.orgId, orgIds));
      await db.delete(sessions).where(inArray(sessions.orgId, orgIds));
      await db.delete(users).where(inArray(users.orgId, orgIds));
      await db
        .delete(rolePermissions)
        .where(inArray(rolePermissions.orgId, orgIds));
      await db.delete(roles).where(inArray(roles.orgId, orgIds));
      await db.delete(groups).where(inArray(groups.orgId, orgIds));
      await db.delete(organizations).where(inArray(organizations.id, orgIds));
    } finally {
      setDatabaseForTests(undefined);
      await pool.end();
    }
  });

  it("mencatat kategori dan tiga jenis transaksi, lalu menghitung ringkasan dan filter", async () => {
    await clearTransactions(orgA, groupA);
    revalidatePath.mockClear();

    const kasCategory = await createCategory(
      tokenA,
      `Kas Rutin ${randomUUID().slice(0, 6)}`,
      "kas_rutin",
    );
    const incomeCategory = await createCategory(
      tokenA,
      `Pemasukan Lain ${randomUUID().slice(0, 6)}`,
      "income",
    );
    const expenseCategory = await createCategory(
      tokenA,
      `Pengeluaran ${randomUUID().slice(0, 6)}`,
      "expense",
    );

    const kas = readResult(
      await createTransaction(tokenA, {
        type: "kas_rutin",
        categoryId: kasCategory.id,
        residentId: residentA.id,
        amount: "50000",
        transactionDate: "2026-01-10",
        description: "Iuran Januari",
      }),
    );
    const income1 = readResult(
      await createTransaction(tokenA, {
        type: "income",
        categoryId: incomeCategory.id,
        amount: 25000,
        transactionDate: "2026-01-11",
        description: "Sumbangan",
      }),
    );
    const income2 = readResult(
      await createTransaction(tokenA, {
        type: "income",
        categoryId: incomeCategory.id,
        amount: 5000,
        transactionDate: "2026-01-15",
        description: "Sumbangan tambahan",
      }),
    );
    const expense = readResult(
      await createTransaction(tokenA, {
        type: "expense",
        categoryId: expenseCategory.id,
        amount: 12000,
        transactionDate: "2026-01-12",
        description: "Beli sapu",
      }),
    );

    const kasDetail = readResult(await getTransaction({ id: kas.id }));
    expect(kasDetail).toMatchObject({
      id: kas.id,
      type: "kas_rutin",
      categoryId: kasCategory.id,
      categoryName: kasCategory.name,
      residentId: residentA.id,
      residentName: residentA.name,
      amount: 50000,
      transactionDate: "2026-01-10",
      description: "Iuran Januari",
      createdBy: adminIdA,
      createdByName: adminNameA,
      cancelledAt: null,
      cancelledBy: null,
      cancelledByName: null,
      cancelReason: null,
    });
    expect(kasDetail.createdAt).toBeInstanceOf(Date);

    const incomeRows = readResult(
      await listTransactions({
        type: "income",
        categoryId: incomeCategory.id,
      }),
    );
    expect(incomeRows.map((row) => row.id)).toEqual([income2.id, income1.id]);
    expect(incomeRows.every((row) => row.residentId === null)).toBe(true);

    const filteredByStart = readResult(
      await listTransactions({
        type: "income",
        categoryId: incomeCategory.id,
        startDate: "2026-01-12",
      }),
    );
    expect(filteredByStart.map((row) => row.id)).toEqual([income2.id]);

    const filteredByEnd = readResult(
      await listTransactions({
        type: "income",
        categoryId: incomeCategory.id,
        endDate: "2026-01-12",
      }),
    );
    expect(filteredByEnd.map((row) => row.id)).toEqual([income1.id]);

    expect(
      readResult(await getCashSummary({})),
    ).toEqual({
      totalKasRutin: 50000,
      totalIncome: 30000,
      totalExpense: 12000,
      totalIn: 80000,
      totalOut: 12000,
      balance: 68000,
      transactionCount: 4,
    });

    const createdIds = [
      kasCategory.id,
      incomeCategory.id,
      expenseCategory.id,
      kas.id,
      income1.id,
      income2.id,
      expense.id,
    ];
    const audit = await connection.db
      .select({
        action: auditLogs.action,
        entityId: auditLogs.entityId,
        entityType: auditLogs.entityType,
        module: auditLogs.module,
        userId: auditLogs.userId,
      })
      .from(auditLogs)
      .where(scoped(orgA).where(auditLogs, inArray(auditLogs.entityId, createdIds)));
    expect(
      audit.filter(
        (row) =>
          row.entityType === "cash_category" &&
          row.action === "keuangan.kategori.tambah",
      ),
    ).toHaveLength(3);
    expect(
      audit.filter(
        (row) =>
          row.entityType === "cash_transaction" &&
          row.action === "keuangan.transaksi.tambah",
      ),
    ).toHaveLength(4);
    expect(
      audit.every(
        (row) => row.module === "keuangan" && row.userId === adminIdA,
      ),
    ).toBe(true);
    expect(revalidatePath.mock.calls).toEqual(
      Array.from({ length: 7 }, () => [["/keuangan"], ["/beranda"], ["/"]]).flat(),
    );
  });

  it("memvalidasi nominal, deskripsi, tanggal, dan rentang filter", async () => {
    const category = await createCategory(
      tokenA,
      `Validasi ${randomUUID().slice(0, 6)}`,
      "expense",
    );
    const invalidAmounts: unknown[] = [
      0,
      -100,
      12.5,
      "12.5",
      "abc",
      "",
      null,
      undefined,
      2_147_483_648,
    ];

    for (const amount of invalidAmounts) {
      const result = await createTransaction(tokenA, {
        type: "expense",
        categoryId: category.id,
        amount,
        transactionDate: "2026-02-01",
        description: "Uji validasi nominal",
      });
      expectFieldError(result, "amount");
    }
    expect(
      readResult(
        await listTransactions({ type: "expense", categoryId: category.id }),
      ),
    ).toEqual([]);

    const valid = readResult(
      await createTransaction(tokenA, {
        type: "expense",
        categoryId: category.id,
        amount: "15000",
        transactionDate: "2026-02-01",
        description: "Nominal teks diterima",
      }),
    );
    expect(readResult(await getTransaction({ id: valid.id }))).toMatchObject({
      amount: 15000,
      description: "Nominal teks diterima",
    });

    expectFieldError(
      await createTransaction(tokenA, {
        type: "expense",
        categoryId: category.id,
        amount: 1000,
        transactionDate: "2026-02-01",
        description: "   ",
      }),
      "description",
    );
    expectFieldError(
      await createTransaction(tokenA, {
        type: "income",
        categoryId: category.id,
        amount: 1000,
        transactionDate: "2026-02-01",
      }),
      "description",
    );
    const kasCategory = await createCategory(
      tokenA,
      `Kas Otomatis ${randomUUID().slice(0, 6)}`,
      "kas_rutin",
    );
    const autoDescription = readResult(
      await createTransaction(tokenA, {
        type: "kas_rutin",
        categoryId: kasCategory.id,
        residentId: residentA.id,
        amount: 1000,
        transactionDate: "2026-02-01",
      }),
    );
    expect(
      readResult(await getTransaction({ id: autoDescription.id })),
    ).toMatchObject({
      description: `${kasCategory.name} - ${residentA.name}`,
    });
    expectFieldError(
      await createTransaction(tokenA, {
        type: "expense",
        categoryId: category.id,
        amount: 1000,
        transactionDate: "2026-02-30",
        description: "Tanggal tidak ada",
      }),
      "transactionDate",
    );
    expectFieldError(
      await createTransaction(tokenA, {
        type: "expense",
        categoryId: category.id,
        amount: 1000,
        transactionDate: "01-02-2026",
        description: "Format tanggal salah",
      }),
      "transactionDate",
    );
    expectFieldError(
      await listTransactions({
        type: "income",
        startDate: "2026-02-10",
        endDate: "2026-02-01",
      }),
      "endDate",
    );
    expectFieldError(
      await cancelCashTransaction({ id: valid.id, reason: "   " }),
      "reason",
    );
  });

  it("menolak kategori salah jenis atau arsip dan warga di luar kelompok atau arsip", async () => {
    const incomeCategory = await createCategory(
      tokenA,
      `Salah Jenis ${randomUUID().slice(0, 6)}`,
      "income",
    );
    const expenseCategory = await createCategory(
      tokenA,
      `Akan Diarsip ${randomUUID().slice(0, 6)}`,
      "expense",
    );
    const kasCategory = await createCategory(
      tokenA,
      `Kas Untuk Warga ${randomUUID().slice(0, 6)}`,
      "kas_rutin",
    );

    expect(
      await createTransaction(tokenA, {
        type: "kas_rutin",
        categoryId: incomeCategory.id,
        residentId: residentA.id,
        amount: 10000,
        transactionDate: "2026-01-05",
        description: "Kategori salah jenis",
      }),
    ).toEqual(categoryNotFound);

    const incomeWithResident = readResult(
      await createTransaction(tokenA, {
        type: "income",
        categoryId: incomeCategory.id,
        residentId: residentA.id,
        amount: 1000,
        transactionDate: "2026-01-05",
        description: "Pemasukan tanpa warga",
      }),
    );
    expect(
      readResult(await getTransaction({ id: incomeWithResident.id })),
    ).toMatchObject({
      type: "income",
      categoryName: incomeCategory.name,
      residentId: null,
      residentName: null,
    });

    readResult(
      await archiveCashCategory({
        id: expenseCategory.id,
        reason: "Tidak dipakai lagi.",
      }),
    );
    expect(
      await createTransaction(tokenA, {
        type: "expense",
        categoryId: expenseCategory.id,
        amount: 5000,
        transactionDate: "2026-01-06",
        description: "Kategori arsip",
      }),
    ).toEqual(categoryNotFound);

    for (const residentId of [
      archivedResidentA.id,
      residentB.id,
      residentOther.id,
    ]) {
      expect(
        await createTransaction(tokenA, {
          type: "kas_rutin",
          categoryId: kasCategory.id,
          residentId,
          amount: 5000,
          transactionDate: "2026-01-06",
          description: "Warga tidak valid",
        }),
      ).toEqual(residentNotFound);
    }
    expectFieldError(
      await createTransaction(tokenA, {
        type: "kas_rutin",
        categoryId: kasCategory.id,
        residentId: null,
        amount: 5000,
        transactionDate: "2026-01-06",
        description: "Tanpa warga",
      }),
      "residentId",
    );

    const optionsA = readResult(await listResidentOptions({}));
    expect(optionsA.map((row) => row.id)).toContain(residentA.id);
    expect(optionsA.map((row) => row.id)).not.toContain(archivedResidentA.id);
    expect(optionsA.map((row) => row.id)).not.toContain(residentB.id);
    expect(optionsA.map((row) => row.id)).not.toContain(residentOther.id);

    cookie.value = tokenGroupB;
    const optionsB = readResult(await listResidentOptions({}));
    expect(optionsB.map((row) => row.id)).toContain(residentB.id);
    expect(optionsB.map((row) => row.id)).not.toContain(residentA.id);

    cookie.value = tokenA;
    const forged = readResult(
      await createTransaction(tokenA, {
        type: "income",
        categoryId: incomeCategory.id,
        amount: 2000,
        transactionDate: "2026-01-07",
        description: "Cakupan dari sesi",
        orgId: orgB,
        groupId: groupOther,
        createdBy: adminIdB,
      }),
    );
    const [stored] = await connection.db
      .select({
        orgId: cashTransactions.orgId,
        groupId: cashTransactions.groupId,
        createdBy: cashTransactions.createdBy,
      })
      .from(cashTransactions)
      .where(eq(cashTransactions.id, forged.id));
    expect(stored).toEqual({ orgId: orgA, groupId: groupA, createdBy: adminIdA });
  });

  it("mengubah dan mengarsipkan kategori tanpa menghilangkan transaksi lama", async () => {
    const initialName = `Kategori Siklus ${randomUUID().slice(0, 6)}`;
    const category = await createCategory(tokenA, initialName, "kas_rutin");

    expect(
      await createCashCategory({
        name: initialName.toLowerCase(),
        type: "kas_rutin",
      }),
    ).toMatchObject({ ok: false, code: "DUPLICATE_CATEGORY" });

    const renamed = `Kategori Ganti ${randomUUID().slice(0, 6)}`;
    readResult(
      await updateCashCategory({
        id: category.id,
        name: renamed,
        type: "kas_rutin",
      }),
    );
    let listed = readResult(await listCashCategories({})).find(
      (row) => row.id === category.id,
    );
    expect(listed).toMatchObject({ name: renamed, type: "kas_rutin" });

    readResult(
      await updateCashCategory({
        id: category.id,
        name: renamed,
        type: "income",
      }),
    );
    listed = readResult(await listCashCategories({})).find(
      (row) => row.id === category.id,
    );
    expect(listed).toMatchObject({ name: renamed, type: "income" });

    readResult(
      await updateCashCategory({
        id: category.id,
        name: renamed,
        type: "kas_rutin",
      }),
    );

    const resident = await addResident(
      orgA,
      groupA,
      `Warga Siklus ${randomUUID().slice(0, 6)}`,
    );
    const oldTransaction = readResult(
      await createTransaction(tokenA, {
        type: "kas_rutin",
        categoryId: category.id,
        residentId: resident.id,
        amount: 10000,
        transactionDate: "2026-01-20",
        description: "Transaksi sebelum arsip",
      }),
    );

    expect(
      await updateCashCategory({
        id: category.id,
        name: renamed,
        type: "expense",
      }),
    ).toMatchObject({ ok: false, code: "CATEGORY_IN_USE" });
    const finalName = `Kategori Dipakai ${randomUUID().slice(0, 6)}`;
    readResult(
      await updateCashCategory({
        id: category.id,
        name: finalName,
        type: "kas_rutin",
      }),
    );

    expectFieldError(
      await archiveCashCategory({ id: category.id, reason: "  " }),
      "reason",
    );
    const archiveReason = "Kategori diganti yang baru.";
    readResult(
      await archiveCashCategory({ id: category.id, reason: archiveReason }),
    );

    const oldDetail = readResult(
      await getTransaction({ id: oldTransaction.id }),
    );
    expect(oldDetail).toMatchObject({
      id: oldTransaction.id,
      categoryName: finalName,
      categoryArchivedAt: expect.any(Date),
      residentId: resident.id,
      residentName: resident.name,
    });
    expect(
      readResult(
        await listTransactions({
          type: "kas_rutin",
          categoryId: category.id,
        }),
      ).map((row) => row.id),
    ).toContain(oldTransaction.id);

    const archived = readResult(await listCashCategories({})).find(
      (row) => row.id === category.id,
    );
    expect(archived).toMatchObject({
      name: finalName,
      archivedAt: expect.any(Date),
      archiveReason,
    });

    expect(
      await createTransaction(tokenA, {
        type: "kas_rutin",
        categoryId: category.id,
        residentId: resident.id,
        amount: 1000,
        transactionDate: "2026-01-21",
        description: "Transaksi baru kategori arsip",
      }),
    ).toEqual(categoryNotFound);
    expect(
      await updateCashCategory({
        id: category.id,
        name: finalName,
        type: "kas_rutin",
      }),
    ).toEqual(archivedCategoryNotFound);
    expect(
      await archiveCashCategory({ id: category.id, reason: "Arsip lagi." }),
    ).toEqual(archivedCategoryNotFound);

    const activeCategory = await createCategory(
      tokenA,
      `Kategori Warga Arsip ${randomUUID().slice(0, 6)}`,
      "kas_rutin",
    );
    const activeResident = await addResident(
      orgA,
      groupA,
      `Warga Akan Diarsip ${randomUUID().slice(0, 6)}`,
    );
    const residentTransaction = readResult(
      await createTransaction(tokenA, {
        type: "kas_rutin",
        categoryId: activeCategory.id,
        residentId: activeResident.id,
        amount: 15000,
        transactionDate: "2026-01-22",
        description: "Transaksi sebelum warga arsip",
      }),
    );
    await connection.db
      .update(residents)
      .set({ archivedAt: new Date(), archiveReason: "Pindah rumah." })
      .where(
        groupScoped(orgA, groupA).where(
          residents,
          eq(residents.id, activeResident.id),
        ),
      );

    expect(
      readResult(await getTransaction({ id: residentTransaction.id })),
    ).toMatchObject({
      residentId: activeResident.id,
      residentName: activeResident.name,
    });
    expect(
      readResult(await listResidentOptions({})).map((row) => row.id),
    ).not.toContain(activeResident.id);
    expect(
      await createTransaction(tokenA, {
        type: "kas_rutin",
        categoryId: activeCategory.id,
        residentId: activeResident.id,
        amount: 1000,
        transactionDate: "2026-01-23",
        description: "Warga arsip",
      }),
    ).toEqual(residentNotFound);
  });

  it("menyimpan bulan mulai iuran di metadata kategori dan memvalidasinya", async () => {
    const name = `Kategori Mulai ${randomUUID().slice(0, 6)}`;
    const created = readResult(
      await createCashCategory({
        name,
        type: "kas_rutin",
        duesStartMonth: "2025-01",
      }),
    );
    let listed = readResult(await listCashCategories({})).find(
      (row) => row.id === created.id,
    );
    expect(listed?.metadata).toEqual({ duesStartMonth: "2025-01" });

    readResult(
      await updateCashCategory({
        id: created.id,
        name,
        type: "kas_rutin",
        duesStartMonth: "2025-03",
      }),
    );
    listed = readResult(await listCashCategories({})).find(
      (row) => row.id === created.id,
    );
    expect(listed?.metadata).toEqual({ duesStartMonth: "2025-03" });

    readResult(
      await updateCashCategory({
        id: created.id,
        name,
        type: "kas_rutin",
        duesStartMonth: "",
      }),
    );
    listed = readResult(await listCashCategories({})).find(
      (row) => row.id === created.id,
    );
    expect(listed?.metadata).toEqual({});

    expectFieldError(
      await createCashCategory({
        name: `${name} Salah`,
        type: "kas_rutin",
        duesStartMonth: "2025-13",
      }),
      "duesStartMonth",
    );
    expectFieldError(
      await createCashCategory({
        name: `${name} Pendek`,
        type: "kas_rutin",
        duesStartMonth: "2025-1",
      }),
      "duesStartMonth",
    );

    const income = readResult(
      await createCashCategory({
        name: `${name} Masuk`,
        type: "income",
        duesStartMonth: "2025-01",
      }),
    );
    listed = readResult(await listCashCategories({})).find(
      (row) => row.id === income.id,
    );
    expect(listed?.metadata).toEqual({});
  });

  it("menyimpan bulan iuran terpisah dari tanggal bayar dan memakainya untuk tracking", async () => {
    const category = await createCategory(
      tokenA,
      `Kas Periode ${randomUUID().slice(0, 6)}`,
      "kas_rutin",
    );
    const resident = await addResident(
      orgA,
      groupA,
      `Warga Periode ${randomUUID().slice(0, 6)}`,
    );

    const latePayment = readResult(
      await createTransaction(tokenA, {
        type: "kas_rutin",
        categoryId: category.id,
        residentId: resident.id,
        amount: 20000,
        transactionDate: "2027-01-05",
        periodMonth: "2026-10",
        description: "Pembayaran bulan Januari",
      }),
    );
    expect(readResult(await getTransaction({ id: latePayment.id }))).toMatchObject({
      transactionDate: "2027-01-05",
      periodMonth: "2026-10-01",
      description: "Pembayaran bulan Januari",
    });

    const defaultPeriod = readResult(
      await createTransaction(tokenA, {
        type: "kas_rutin",
        categoryId: category.id,
        residentId: resident.id,
        amount: 20000,
        transactionDate: "2026-11-05",
        description: "Bulan mengikuti tanggal bayar",
      }),
    );
    expect(
      readResult(await getTransaction({ id: defaultPeriod.id })).periodMonth,
    ).toBe("2026-11-01");

    for (const periodMonth of ["2026-13", "0000-01", "1999-12", "2101-01"]) {
      expectFieldError(
        await createTransaction(tokenA, {
          type: "kas_rutin",
          categoryId: category.id,
          residentId: resident.id,
          amount: 20000,
          transactionDate: "2026-11-05",
          periodMonth,
        }),
        "periodMonth",
      );
    }

    for (const transactionDate of ["1999-12-31", "2101-01-01"]) {
      expectFieldError(
        await createTransaction(tokenA, {
          type: "kas_rutin",
          categoryId: category.id,
          residentId: resident.id,
          amount: 20000,
          transactionDate,
        }),
        "periodMonth",
      );
    }

    for (const periodMonth of ["2000-01", "2100-12"]) {
      const payment = readResult(await createTransaction(tokenA, {
        type: "kas_rutin",
        categoryId: category.id,
        residentId: resident.id,
        amount: 20000,
        transactionDate: "2026-11-05",
        periodMonth,
      }));
      expect(readResult(await getTransaction({ id: payment.id })).periodMonth)
        .toBe(`${periodMonth}-01`);
    }

    const incomeCategory = await createCategory(
      tokenA,
      `Masuk Periode ${randomUUID().slice(0, 6)}`,
      "income",
    );
    const income = readResult(
      await createTransaction(tokenA, {
        type: "income",
        categoryId: incomeCategory.id,
        amount: 15000,
        transactionDate: "2026-12-16",
        periodMonth: "2026-10",
        description: "Pemasukan mengabaikan bulan iuran",
      }),
    );
    expect(
      readResult(await getTransaction({ id: income.id })).periodMonth,
    ).toBeNull();

    const otherCategory = await createCategory(
      tokenA,
      `Kas Pembanding ${randomUUID().slice(0, 6)}`,
      "kas_rutin",
    );
    readResult(
      await createTransaction(tokenA, {
        type: "kas_rutin",
        categoryId: otherCategory.id,
        residentId: resident.id,
        amount: 35000,
        transactionDate: "2026-10-05",
      }),
    );

    const tracking2026 = readResult(
      await listTrackingTransactions({ year: 2026, categoryId: category.id }),
    );
    expect(tracking2026).toHaveLength(2);
    expect(tracking2026.map((row) => row.periodMonth)).toEqual([
      "2026-10-01",
      "2026-11-01",
    ]);

    expect(
      readResult(
        await listTrackingTransactions({ year: 2027, categoryId: category.id }),
      ),
    ).toHaveLength(0);
    expectFieldError(await listTrackingTransactions({ year: 2026 }), "categoryId");
  });

  it("membatalkan transaksi sekali saja dan mengecualikannya dari saldo serta laporan", async () => {
    await clearTransactions(orgA, groupA);
    const kasCategory = await createCategory(
      tokenA,
      `Laporan Kas ${randomUUID().slice(0, 6)}`,
      "kas_rutin",
    );
    const incomeCategory = await createCategory(
      tokenA,
      `Laporan Masuk ${randomUUID().slice(0, 6)}`,
      "income",
    );
    const expenseCategory = await createCategory(
      tokenA,
      `Laporan Keluar ${randomUUID().slice(0, 6)}`,
      "expense",
    );

    readResult(
      await createTransaction(tokenA, {
        type: "kas_rutin",
        categoryId: kasCategory.id,
        residentId: residentA.id,
        amount: 100000,
        transactionDate: "2026-02-01",
        description: "Kas sebelum periode",
      }),
    );
    readResult(
      await createTransaction(tokenA, {
        type: "expense",
        categoryId: expenseCategory.id,
        amount: 20000,
        transactionDate: "2026-02-02",
        description: "Pengeluaran sebelum periode",
      }),
    );
    const preCancelled = readResult(
      await createTransaction(tokenA, {
        type: "income",
        categoryId: incomeCategory.id,
        amount: 5000,
        transactionDate: "2026-02-03",
        description: "Dibatalkan sebelum periode",
      }),
    );
    readResult(
      await cancelCashTransaction({
        id: preCancelled.id,
        reason: "Salah catat.",
      }),
    );
    readResult(
      await createTransaction(tokenA, {
        type: "kas_rutin",
        categoryId: kasCategory.id,
        residentId: residentA.id,
        amount: 30000,
        transactionDate: "2026-02-10",
        description: "Kas dalam periode",
      }),
    );
    readResult(
      await createTransaction(tokenA, {
        type: "income",
        categoryId: incomeCategory.id,
        amount: 15000,
        transactionDate: "2026-02-15",
        description: "Pemasukan dalam periode",
      }),
    );
    const cancelTarget = readResult(
      await createTransaction(tokenA, {
        type: "income",
        categoryId: incomeCategory.id,
        amount: 7000,
        transactionDate: "2026-02-18",
        description: "Akan dibatalkan dalam periode",
      }),
    );
    readResult(
      await createTransaction(tokenA, {
        type: "expense",
        categoryId: expenseCategory.id,
        amount: 10000,
        transactionDate: "2026-02-20",
        description: "Pengeluaran dalam periode",
      }),
    );
    readResult(
      await createTransaction(tokenA, {
        type: "income",
        categoryId: incomeCategory.id,
        amount: 40000,
        transactionDate: "2026-02-25",
        description: "Pemasukan setelah periode",
      }),
    );

    revalidatePath.mockClear();
    expect(readResult(await getCashSummary({})).balance).toBe(162000);
    expectFieldError(
      await cancelCashTransaction({ id: cancelTarget.id, reason: "   " }),
      "reason",
    );
    expect(revalidatePath).not.toHaveBeenCalled();

    const attempts = await Promise.all([
      cancelCashTransaction({
        id: cancelTarget.id,
        reason: "Salah catat nominal",
      }),
      cancelCashTransaction({
        id: cancelTarget.id,
        reason: "Salah catat nominal",
      }),
    ]);
    expect(attempts).toContainEqual({ ok: true, data: { id: cancelTarget.id } });
    expect(attempts).toContainEqual(transactionNotFound);
    expect(revalidatePath.mock.calls).toEqual([["/keuangan"], ["/beranda"], ["/"]]);
    expect(readResult(await getTransaction({ id: cancelTarget.id }))).toMatchObject({
      cancelledAt: expect.any(Date),
      cancelledBy: adminIdA,
      cancelledByName: adminNameA,
      cancelReason: "Salah catat nominal",
    });

    revalidatePath.mockClear();
    await expect(
      cancelCashTransaction({
        id: cancelTarget.id,
        reason: "Pembatalan kedua",
      }),
    ).resolves.toEqual(transactionNotFound);
    expect(revalidatePath).not.toHaveBeenCalled();

    const cancelAudit = await connection.db
      .select({
        action: auditLogs.action,
        module: auditLogs.module,
        entityType: auditLogs.entityType,
        userId: auditLogs.userId,
      })
      .from(auditLogs)
      .where(
        scoped(orgA).where(
          auditLogs,
          eq(auditLogs.entityId, cancelTarget.id),
          eq(auditLogs.action, "keuangan.transaksi.batal"),
        ),
      );
    expect(cancelAudit).toEqual([
      {
        action: "keuangan.transaksi.batal",
        module: "keuangan",
        entityType: "cash_transaction",
        userId: adminIdA,
      },
    ]);

    expectFieldError(
      await getCashReport({ startDate: "2026-02-20", endDate: "2026-02-10" }),
      "endDate",
    );
    const report = readResult(
      await getCashReport({
        startDate: "2026-02-10",
        endDate: "2026-02-20",
      }),
    );
    expect(report).toMatchObject({
      startDate: "2026-02-10",
      endDate: "2026-02-20",
      openingBalance: 80000,
      totalKasRutin: 30000,
      totalIncome: 15000,
      totalExpense: 10000,
      totalIn: 45000,
      totalOut: 10000,
      closingBalance: 115000,
      transactionCount: 3,
    });
    expect(report.monthly).toEqual([
      { month: "2026-02", totalIn: 45000, totalOut: 10000 },
    ]);
    expect(report.byCategory).toHaveLength(3);
    expect(report.byCategory).toEqual(
      expect.arrayContaining([
        {
          categoryId: kasCategory.id,
          categoryName: kasCategory.name,
          type: "kas_rutin",
          total: 30000,
        },
        {
          categoryId: incomeCategory.id,
          categoryName: incomeCategory.name,
          type: "income",
          total: 15000,
        },
        {
          categoryId: expenseCategory.id,
          categoryName: expenseCategory.name,
          type: "expense",
          total: 10000,
        },
      ]),
    );

    expect(readResult(await getCashSummary({}))).toEqual({
      totalKasRutin: 130000,
      totalIncome: 55000,
      totalExpense: 30000,
      totalIn: 185000,
      totalOut: 30000,
      balance: 155000,
      transactionCount: 6,
    });

    const history = readResult(
      await listTransactions({
        type: "income",
        categoryId: incomeCategory.id,
      }),
    );
    expect(history).toHaveLength(4);
    expect(history.map((row) => row.id)).toContain(cancelTarget.id);
    expect(history.map((row) => row.id)).toContain(preCancelled.id);
    expect(
      history.find((row) => row.id === cancelTarget.id),
    ).toMatchObject({
      cancelledAt: expect.any(Date),
      cancelReason: "Salah catat nominal",
    });
  });

  it("mengisolasi data antar kelompok dalam satu RT dan antar RT", async () => {
    await clearTransactions(orgA, groupA);
    await clearTransactions(orgA, groupB);
    await clearTransactions(orgB, groupOther);

    const catA = await createCategory(
      tokenA,
      `Isolasi Bapak ${randomUUID().slice(0, 6)}`,
      "kas_rutin",
    );
    const catB = await createCategory(
      tokenGroupB,
      `Isolasi Ibu ${randomUUID().slice(0, 6)}`,
      "kas_rutin",
    );
    const catOther = await createCategory(
      tokenOther,
      `Isolasi RT Lain ${randomUUID().slice(0, 6)}`,
      "kas_rutin",
    );

    const txA = readResult(
      await createTransaction(tokenA, {
        type: "kas_rutin",
        categoryId: catA.id,
        residentId: residentA.id,
        amount: 10000,
        transactionDate: "2026-03-10",
        description: "Kas kelompok A",
      }),
    );
    const txB = readResult(
      await createTransaction(tokenGroupB, {
        type: "kas_rutin",
        categoryId: catB.id,
        residentId: residentB.id,
        amount: 20000,
        transactionDate: "2026-03-10",
        description: "Kas kelompok B",
      }),
    );
    const txOther = readResult(
      await createTransaction(tokenOther, {
        type: "kas_rutin",
        categoryId: catOther.id,
        residentId: residentOther.id,
        amount: 30000,
        transactionDate: "2026-03-10",
        description: "Kas RT lain",
      }),
    );

    const actors = [
      {
        label: "kelompok A",
        token: tokenA,
        categoryId: catA.id,
        residentId: residentA.id,
        transactionId: txA.id,
        amount: 10000,
      },
      {
        label: "kelompok B",
        token: tokenGroupB,
        categoryId: catB.id,
        residentId: residentB.id,
        transactionId: txB.id,
        amount: 20000,
      },
      {
        label: "RT lain",
        token: tokenOther,
        categoryId: catOther.id,
        residentId: residentOther.id,
        transactionId: txOther.id,
        amount: 30000,
      },
    ];

    revalidatePath.mockClear();
    for (const actor of actors) {
      cookie.value = actor.token;
      const list = readResult(await listTransactions({ type: "kas_rutin" }));
      expect(list.map((row) => row.id)).toContain(actor.transactionId);
      const categories = readResult(await listCashCategories({}));
      expect(categories.map((row) => row.id)).toContain(actor.categoryId);
      const residentOptions = readResult(await listResidentOptions({}));
      expect(residentOptions.map((row) => row.id)).toContain(actor.residentId);

      const summary = readResult(await getCashSummary({}));
      expect(summary).toEqual({
        totalKasRutin: actor.amount,
        totalIncome: 0,
        totalExpense: 0,
        totalIn: actor.amount,
        totalOut: 0,
        balance: actor.amount,
        transactionCount: 1,
      });

      const report = readResult(
        await getCashReport({
          startDate: "2026-03-01",
          endDate: "2026-03-31",
        }),
      );
      expect(report).toMatchObject({
        openingBalance: 0,
        totalKasRutin: actor.amount,
        totalExpense: 0,
        closingBalance: actor.amount,
        transactionCount: 1,
      });
      expect(report.byCategory).toEqual([
        {
          categoryId: actor.categoryId,
          categoryName: expect.any(String),
          type: "kas_rutin",
          total: actor.amount,
        },
      ]);

      for (const other of actors.filter(
        (candidate) => candidate.token !== actor.token,
      )) {
        expect(list.map((row) => row.id)).not.toContain(other.transactionId);
        expect(categories.map((row) => row.id)).not.toContain(other.categoryId);
        expect(residentOptions.map((row) => row.id)).not.toContain(
          other.residentId,
        );
        await expect(getTransaction({ id: other.transactionId })).resolves.toEqual({
          ok: true,
          data: null,
        });
        await expect(
          cancelCashTransaction({
            id: other.transactionId,
            reason: "Coba lintas kelompok",
          }),
        ).resolves.toEqual(transactionNotFound);
        await expect(
          updateCashCategory({
            id: other.categoryId,
            name: "Ubah lintas",
            type: "kas_rutin",
          }),
        ).resolves.toEqual(archivedCategoryNotFound);
        await expect(
          archiveCashCategory({
            id: other.categoryId,
            reason: "Coba arsip lintas",
          }),
        ).resolves.toEqual(archivedCategoryNotFound);
        await expect(
          createTransaction(actor.token, {
            type: "kas_rutin",
            categoryId: other.categoryId,
            residentId: other.residentId,
            amount: 1000,
            transactionDate: "2026-03-11",
            description: "Kategori lintas",
          }),
        ).resolves.toEqual(categoryNotFound);
        await expect(
          createTransaction(actor.token, {
            type: "kas_rutin",
            categoryId: actor.categoryId,
            residentId: other.residentId,
            amount: 1000,
            transactionDate: "2026-03-11",
            description: "Warga lintas",
          }),
        ).resolves.toEqual(residentNotFound);
      }
    }
    expect(revalidatePath).not.toHaveBeenCalled();

    cookie.value = tokenA;
    readResult(await cancelCashTransaction({ id: txA.id, reason: "Salah catat." }));
    expect(readResult(await getCashSummary({})).balance).toBe(0);
    for (const actor of actors.slice(1)) {
      cookie.value = actor.token;
      expect(readResult(await getCashSummary({})).balance).toBe(actor.amount);
      const report = readResult(await getCashReport({
        startDate: "2026-03-01",
        endDate: "2026-03-31",
      }));
      expect(report.closingBalance).toBe(actor.amount);
    }

    cookie.value = tokenA;
    const incomeCategory = await createCategory(
      tokenA,
      `Cakupan Sesi ${randomUUID().slice(0, 6)}`,
      "income",
    );
    const forged = readResult(
      await createTransaction(tokenA, {
        type: "income",
        categoryId: incomeCategory.id,
        amount: 4000,
        transactionDate: "2026-03-12",
        description: "Cakupan sesi palsu",
        orgId: orgB,
        groupId: groupOther,
        createdBy: adminIdB,
      }),
    );
    const [stored] = await connection.db
      .select({
        orgId: cashTransactions.orgId,
        groupId: cashTransactions.groupId,
        createdBy: cashTransactions.createdBy,
      })
      .from(cashTransactions)
      .where(eq(cashTransactions.id, forged.id));
    expect(stored).toEqual({ orgId: orgA, groupId: groupA, createdBy: adminIdA });
  });

  it("menolak aksi tulis untuk akun lihat-saja dan menolak semua akses tanpa izin", async () => {
    const category = await createCategory(
      tokenA,
      `Izin Kategori ${randomUUID().slice(0, 6)}`,
      "income",
    );
    const transaction = readResult(
      await createTransaction(tokenA, {
        type: "income",
        categoryId: category.id,
        amount: 5000,
        transactionDate: "2026-03-15",
        description: "Target uji izin",
      }),
    );

    cookie.value = tokenReader;
    revalidatePath.mockClear();
    expect(
      readResult(
        await listTransactions({
          type: "income",
          categoryId: category.id,
        }),
      ).map((row) => row.id),
    ).toContain(transaction.id);
    expect(readResult(await getTransaction({ id: transaction.id }))).toMatchObject({
      id: transaction.id,
    });
    expect(readResult(await getCashSummary({}))).toMatchObject({
      transactionCount: expect.any(Number),
    });
    expect(
      readResult(
        await getCashReport({
          startDate: "2026-03-01",
          endDate: "2026-03-31",
        }),
      ),
    ).toMatchObject({ startDate: "2026-03-01" });
    expect(
      readResult(await listCashCategories({})).map((row) => row.id),
    ).toContain(category.id);

    await expect(listResidentOptions({})).resolves.toMatchObject(forbidden);
    await expect(
      createTransaction(tokenReader, {
        type: "income",
        categoryId: category.id,
        amount: 1000,
        transactionDate: "2026-03-16",
        description: "Ditolak izin",
      }),
    ).resolves.toMatchObject(forbidden);
    await expect(
      cancelCashTransaction({
        id: transaction.id,
        reason: "Ditolak izin",
      }),
    ).resolves.toMatchObject(forbidden);
    await expect(
      createCashCategory({
        name: `Ditolak ${randomUUID().slice(0, 6)}`,
        type: "income",
      }),
    ).resolves.toMatchObject(forbidden);
    await expect(
      updateCashCategory({
        id: category.id,
        name: "Ubah ditolak",
        type: "income",
      }),
    ).resolves.toMatchObject(forbidden);
    await expect(
      archiveCashCategory({
        id: category.id,
        reason: "Ditolak izin",
      }),
    ).resolves.toMatchObject(forbidden);
    expect(revalidatePath).not.toHaveBeenCalled();

    const stillTransaction = readResult(
      await getTransaction({ id: transaction.id }),
    );
    expect(stillTransaction?.cancelledAt).toBeNull();
    const stillCategory = readResult(await listCashCategories({})).find(
      (row) => row.id === category.id,
    );
    expect(stillCategory).toMatchObject({
      name: category.name,
      archivedAt: null,
    });

    cookie.value = tokenNoAccess;
    revalidatePath.mockClear();
    await expect(
      listTransactions({ type: "income" }),
    ).resolves.toMatchObject(forbidden);
    await expect(
      getTransaction({ id: transaction.id }),
    ).resolves.toMatchObject(forbidden);
    await expect(listCashCategories({})).resolves.toMatchObject(forbidden);
    await expect(
      listTrackingTransactions({ year: 2026, categoryId: category.id }),
    ).resolves.toMatchObject(forbidden);
    await expect(listResidentOptions({})).resolves.toMatchObject(forbidden);
    await expect(getCashSummary({})).resolves.toMatchObject(forbidden);
    await expect(
      getCashReport({
        startDate: "2026-03-01",
        endDate: "2026-03-31",
      }),
    ).resolves.toMatchObject(forbidden);
    await expect(
      createTransaction(tokenNoAccess, {
        type: "income",
        categoryId: category.id,
        amount: 1000,
        transactionDate: "2026-03-16",
        description: "Ditolak tanpa izin",
      }),
    ).resolves.toMatchObject(forbidden);
    await expect(
      cancelCashTransaction({
        id: transaction.id,
        reason: "Ditolak tanpa izin",
      }),
    ).resolves.toMatchObject(forbidden);
    await expect(
      createCashCategory({
        name: `Tanpa Izin ${randomUUID().slice(0, 6)}`,
        type: "income",
      }),
    ).resolves.toMatchObject(forbidden);
    await expect(
      updateCashCategory({
        id: category.id,
        name: "Tanpa izin",
        type: "income",
      }),
    ).resolves.toMatchObject(forbidden);
    await expect(
      archiveCashCategory({
        id: category.id,
        reason: "Tanpa izin",
      }),
    ).resolves.toMatchObject(forbidden);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("memerlukan izin lihat dan ekspor untuk mengunduh laporan", async () => {
    cookie.value = (await createRestrictedAccount(orgA, groupA, true)).token;
    const period = { startDate: "2026-01-01", endDate: "2026-01-31" };
    await expect(getCashReport(period)).resolves.toMatchObject(forbidden);
    await expect(exportCashReportCsv(period)).resolves.toMatchObject(forbidden);
    await expect(exportCashReportXlsx(period)).resolves.toMatchObject(forbidden);
  });

  it("mengekspor rincian transaksi aktif yang sama ke CSV dan XLSX", async () => {
    await clearTransactions(orgA, groupA);
    const suffix = randomUUID().slice(0, 6);
    const kasCategory = await createCategory(
      tokenA,
      `Kas Ekspor ${suffix}`,
      "kas_rutin",
    );
    const incomeCategory = await createCategory(
      tokenA,
      `Masuk Ekspor ${suffix}`,
      "income",
    );
    const expenseCategory = await createCategory(
      tokenA,
      `Keluar Ekspor ${suffix}`,
      "expense",
    );

    const kasDescription = `Iuran "Maret", khusus\nbaris dua ${suffix}`;
    const incomeDescription = `Sumbangan, "besar" ${suffix}`;
    const expenseDescription = `=SUM(A1:A2) ${suffix}`;

    readResult(
      await createTransaction(tokenA, {
        type: "kas_rutin",
        categoryId: kasCategory.id,
        residentId: residentA.id,
        amount: 50000,
        transactionDate: "2026-03-01",
        periodMonth: "2026-03",
        description: kasDescription,
      }),
    );
    readResult(
      await createTransaction(tokenA, {
        type: "income",
        categoryId: incomeCategory.id,
        amount: 25000,
        transactionDate: "2026-03-15",
        description: incomeDescription,
      }),
    );
    readResult(
      await createTransaction(tokenA, {
        type: "expense",
        categoryId: expenseCategory.id,
        amount: 12000,
        transactionDate: "2026-03-31",
        description: expenseDescription,
      }),
    );
    const cancelled = readResult(
      await createTransaction(tokenA, {
        type: "income",
        categoryId: incomeCategory.id,
        amount: 99000,
        transactionDate: "2026-03-10",
        description: `Batal ${suffix}`,
      }),
    );
    cookie.value = tokenA;
    readResult(
      await cancelCashTransaction({
        id: cancelled.id,
        reason: "Salah catat",
      }),
    );
    readResult(
      await createTransaction(tokenA, {
        type: "income",
        categoryId: incomeCategory.id,
        amount: 77000,
        transactionDate: "2026-04-01",
        description: `Luar periode ${suffix}`,
      }),
    );

    const groupBCategory = await addCategory(
      orgA,
      groupB,
      "income",
      `Masuk Ibu ${suffix}`,
    );
    readResult(
      await createTransaction(tokenGroupB, {
        type: "income",
        categoryId: groupBCategory.id,
        amount: 66000,
        transactionDate: "2026-03-20",
        description: `Kelompok lain ${suffix}`,
      }),
    );
    const otherCategory = await addCategory(
      orgB,
      groupOther,
      "income",
      `Masuk RT Lain ${suffix}`,
    );
    readResult(
      await createTransaction(tokenOther, {
        type: "income",
        categoryId: otherCategory.id,
        amount: 55000,
        transactionDate: "2026-03-21",
        description: `RT lain ${suffix}`,
      }),
    );

    cookie.value = tokenA;
    const period = { startDate: "2026-03-01", endDate: "2026-03-31" };
    const csvFile = readResult(await exportCashReportCsv(period));
    const xlsxFile = readResult(await exportCashReportXlsx(period));

    expect(csvFile.filename).toBe("laporan-kas-2026-03-01-2026-03-31.csv");
    expect(csvFile.mimeType).toBe("text/csv;charset=utf-8");
    expect(xlsxFile.filename).toBe(
      "laporan-kas-2026-03-01-2026-03-31.xlsx",
    );
    expect(xlsxFile.mimeType).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );

    const csvText = Buffer.from(csvFile.contentBase64, "base64").toString(
      "utf8",
    );
    const csvRows = parseCsv(csvText);
    const workbook = readXlsx(
      Buffer.from(xlsxFile.contentBase64, "base64"),
    );
    expect(workbook.sheetName).toBe("Transaksi");
    const xlsxRows = workbook.rows.map((row) =>
      row.map((cell) => cell.value),
    );

    const header = [
      "Tanggal Transaksi",
      "Jenis",
      "Kategori",
      "Deskripsi",
      "Warga",
      "Periode Iuran",
      "Nominal (Rp)",
    ];
    expect(csvRows).toEqual([
      header,
      [
        "2026-03-01",
        "Kas Rutin",
        kasCategory.name,
        kasDescription,
        residentA.name,
        "Maret 2026",
        "50000",
      ],
      [
        "2026-03-15",
        "Pemasukan Lain",
        incomeCategory.name,
        incomeDescription,
        "",
        "",
        "25000",
      ],
      [
        "2026-03-31",
        "Pengeluaran",
        expenseCategory.name,
        `'${expenseDescription}`,
        "",
        "",
        "12000",
      ],
    ]);

    expect(csvText.startsWith("\uFEFF")).toBe(true);
    expect(xlsxRows).toEqual([
      header,
      [
        "2026-03-01",
        "Kas Rutin",
        kasCategory.name,
        kasDescription,
        residentA.name,
        "Maret 2026",
        "50000",
      ],
      [
        "2026-03-15",
        "Pemasukan Lain",
        incomeCategory.name,
        incomeDescription,
        "",
        "",
        "25000",
      ],
      [
        "2026-03-31",
        "Pengeluaran",
        expenseCategory.name,
        expenseDescription,
        "",
        "",
        "12000",
      ],
    ]);
    expect(workbook.rows.slice(1).map((row) => row[6].kind)).toEqual([
      "number",
      "number",
      "number",
    ]);
    expect(
      workbook.rows
        .slice(1)
        .reduce((total, row) => total + Number(row[6].value), 0),
    ).toBe(87000);

    for (const absent of [
      "Batal",
      "Luar periode",
      "Kelompok lain",
      "RT lain",
    ]) {
      expect(csvText).not.toContain(absent);
      expect(xlsxRows.flat().join("\n")).not.toContain(absent);
    }

    const emptyPeriod = { startDate: "2020-01-01", endDate: "2020-01-31" };
    await expect(exportCashReportCsv(emptyPeriod)).resolves.toMatchObject({
      ok: false,
      code: "EMPTY_PERIOD",
      error: "Tidak ada transaksi pada periode ini untuk diunduh.",
    });
    await expect(exportCashReportXlsx(emptyPeriod)).resolves.toMatchObject({
      ok: false,
      code: "EMPTY_PERIOD",
      error: "Tidak ada transaksi pada periode ini untuk diunduh.",
    });
  });

  it("mencari transaksi, mendata warga aktif, nama organisasi, dan tren bulanan", async () => {
    await clearTransactions(orgA, groupA);
    const suffix = randomUUID().slice(0, 6);
    const expenseCategory = await createCategory(
      tokenA,
      `Kategori Cari ${suffix}`,
      "expense",
    );
    const incomeCategory = await createCategory(
      tokenA,
      `Pemasukan ${suffix}`,
      "income",
    );
    const kasCategory = await createCategory(
      tokenA,
      `Kas ${suffix}`,
      "kas_rutin",
    );

    const byDescription = readResult(
      await createTransaction(tokenA, {
        type: "expense",
        categoryId: expenseCategory.id,
        amount: 30000,
        transactionDate: "2026-05-01",
        description: `Belanja ${suffix}`,
      }),
    );
    const byCategory = readResult(
      await createTransaction(tokenA, {
        type: "income",
        categoryId: incomeCategory.id,
        amount: 10000,
        transactionDate: "2026-06-02",
        description: "Tanpa kata kunci khusus",
      }),
    );
    const percentLiteral = readResult(
      await createTransaction(tokenA, {
        type: "expense",
        categoryId: expenseCategory.id,
        amount: 5000,
        transactionDate: "2026-05-03",
        description: `Diskon 50% ${suffix}`,
      }),
    );
    readResult(
      await createTransaction(tokenA, {
        type: "expense",
        categoryId: expenseCategory.id,
        amount: 5000,
        transactionDate: "2026-05-04",
        description: `Diskon 500 ${suffix}`,
      }),
    );
    const kas = readResult(
      await createTransaction(tokenA, {
        type: "kas_rutin",
        categoryId: kasCategory.id,
        residentId: residentA.id,
        amount: 40000,
        transactionDate: "2026-05-10",
        description: "Iuran warga",
      }),
    );

    const listIds = async (input: Record<string, unknown>) =>
      readResult(await listTransactions(input)).map((row) => row.id);

    expect(
      await listIds({ type: "expense", search: `belanja ${suffix}` }),
    ).toEqual([byDescription.id]);
    expect(
      await listIds({ type: "income", search: `Pemasukan ${suffix}` }),
    ).toEqual([byCategory.id]);
    expect(await listIds({ type: "kas_rutin", search: residentA.name })).toContain(
      kas.id,
    );
    expect(await listIds({ type: "expense", search: "50%" })).toEqual([
      percentLiteral.id,
    ]);

    const report = readResult(
      await getCashReport({
        startDate: "2026-05-01",
        endDate: "2026-06-30",
      }),
    );
    expect(report.monthly).toEqual([
      { month: "2026-05", totalIn: 40000, totalOut: 40000 },
      { month: "2026-06", totalIn: 10000, totalOut: 0 },
    ]);

    cookie.value = tokenReader;
    await expect(
      exportCashReportCsv({ startDate: "2026-05-01", endDate: "2026-06-30" }),
    ).resolves.toMatchObject(forbidden);
    await expect(
      exportCashReportXlsx({ startDate: "2026-05-01", endDate: "2026-06-30" }),
    ).resolves.toMatchObject(forbidden);
    cookie.value = tokenNoAccess;
    await expect(
      exportCashReportCsv({ startDate: "2026-05-01", endDate: "2026-06-30" }),
    ).resolves.toMatchObject(forbidden);
    await expect(
      exportCashReportXlsx({ startDate: "2026-05-01", endDate: "2026-06-30" }),
    ).resolves.toMatchObject(forbidden);
    cookie.value = tokenA;
    const exported = readResult(
      await exportCashReportCsv({
        startDate: "2026-05-01",
        endDate: "2026-06-30",
      }),
    );
    expect(exported.filename).toBe(
      "laporan-kas-2026-05-01-2026-06-30.csv",
    );
    expect(exported.mimeType).toBe("text/csv;charset=utf-8");
    const exportedCsv = Buffer.from(exported.contentBase64, "base64").toString(
      "utf8",
    );
    expect(exportedCsv.startsWith("\uFEFF")).toBe(true);
    const exportedRows = parseCsv(exportedCsv);
    expect(exportedRows[0]).toEqual([
      "Tanggal Transaksi",
      "Jenis",
      "Kategori",
      "Deskripsi",
      "Warga",
      "Periode Iuran",
      "Nominal (Rp)",
    ]);
    expect(exportedRows.slice(1).map((row) => row[6])).toEqual([
      "30000",
      "5000",
      "5000",
      "40000",
      "10000",
    ]);
    const exportedKas = exportedRows.find((row) => row[1] === "Kas Rutin");
    expect(exportedKas?.slice(4, 6)).toEqual([residentA.name, "Mei 2026"]);
    const exportedIncome = exportedRows.find(
      (row) => row[1] === "Pemasukan Lain",
    );
    expect(exportedIncome?.slice(4, 6)).toEqual(["", ""]);

    const activeA = readResult(await listActiveResidents({}));
    expect(activeA.map((row) => row.id)).toContain(residentA.id);
    expect(activeA.map((row) => row.id)).not.toContain(archivedResidentA.id);
    expect(activeA.map((row) => row.id)).not.toContain(residentB.id);
    expect(activeA.map((row) => row.id)).not.toContain(residentOther.id);

    cookie.value = tokenGroupB;
    const activeB = readResult(await listActiveResidents({}));
    expect(activeB.map((row) => row.id)).toContain(residentB.id);
    expect(activeB.map((row) => row.id)).not.toContain(residentA.id);

    cookie.value = tokenReader;
    expect((await listActiveResidents({})).ok).toBe(true);
    await expect(listResidentOptions({})).resolves.toMatchObject(forbidden);

    cookie.value = tokenOther;
    const activeOther = readResult(await listActiveResidents({}));
    expect(activeOther.map((row) => row.id)).toContain(residentOther.id);
    expect(activeOther.map((row) => row.id)).not.toContain(residentA.id);

    cookie.value = tokenNoAccess;
    await expect(listActiveResidents({})).resolves.toMatchObject(forbidden);
    await expect(getCashOrganizationName({})).resolves.toMatchObject(forbidden);

    cookie.value = tokenA;
    const orgNameA = readResult(await getCashOrganizationName({}));
    expect(orgNameA).toContain("RT Keuangan Uji a");
    cookie.value = tokenOther;
    const orgNameB = readResult(await getCashOrganizationName({}));
    expect(orgNameB).toContain("RT Keuangan Uji b");
    expect(orgNameB).not.toBe(orgNameA);
  });

  it("database menegakkan batas nominal, resident, kategori, pembatalan, dan cakupan", async () => {
    const kasCategory = await addCategory(orgA, groupA, "kas_rutin");
    const incomeCategory = await addCategory(orgA, groupA, "income");
    const otherCategory = await addCategory(orgB, groupOther, "kas_rutin");

    const rawTransaction = {
      orgId: orgA,
      groupId: groupA,
      type: "kas_rutin" as const,
      categoryId: kasCategory.id,
      residentId: residentA.id as string | null,
      amount: 10000,
      transactionDate: "2026-04-01",
      periodMonth: "2026-04-01",
      description: "Transaksi langsung",
      createdBy: adminIdA,
    };

    await expect(
      connection.db.insert(cashTransactions).values({
        ...rawTransaction,
        amount: 0,
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_transactions_amount_positive" },
    });
    await expect(
      connection.db.insert(cashTransactions).values({
        ...rawTransaction,
        amount: -5,
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_transactions_amount_positive" },
    });
    await expect(
      connection.db.insert(cashTransactions).values({
        ...rawTransaction,
        description: "   ",
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_transactions_description_not_blank" },
    });
    await expect(
      connection.db.insert(cashTransactions).values({
        ...rawTransaction,
        periodMonth: null,
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_transactions_period_month_check" },
    });
    await expect(
      connection.db.insert(cashTransactions).values({
        ...rawTransaction,
        periodMonth: "2026-04-15",
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_transactions_period_month_check" },
    });
    await expect(
      connection.db.insert(cashTransactions).values({
        ...rawTransaction,
        type: "income",
        categoryId: incomeCategory.id,
        residentId: null,
        periodMonth: "2026-04-01",
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_transactions_period_month_check" },
    });
    await expect(
      connection.db.insert(cashTransactions).values({
        ...rawTransaction,
        residentId: null,
        periodMonth: "2026-04-01",
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_transactions_resident_type_check" },
    });
    await expect(
      connection.db.insert(cashTransactions).values({
        ...rawTransaction,
        type: "income",
        categoryId: incomeCategory.id,
        residentId: residentA.id,
        periodMonth: null,
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_transactions_resident_type_check" },
    });
    await expect(
      connection.db.insert(cashTransactions).values({
        ...rawTransaction,
        type: "expense",
        categoryId: incomeCategory.id,
        residentId: null,
        periodMonth: null,
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_transactions_org_group_category_type_fk" },
    });
    await expect(
      connection.db.insert(cashTransactions).values({
        ...rawTransaction,
        residentId: residentB.id,
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_transactions_org_id_group_id_resident_id_fk" },
    });
    await expect(
      connection.db.insert(cashTransactions).values({
        ...rawTransaction,
        categoryId: otherCategory.id,
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_transactions_org_group_category_type_fk" },
    });
    await expect(
      connection.db.insert(cashTransactions).values({
        ...rawTransaction,
        createdBy: adminIdB,
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_transactions_org_id_created_by_fk" },
    });
    await expect(
      connection.db.insert(cashTransactions).values({
        ...rawTransaction,
        cancelledAt: new Date(),
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_transactions_cancellation_check" },
    });
    await expect(
      connection.db.insert(cashTransactions).values({
        ...rawTransaction,
        cancelledAt: new Date(),
        cancelledBy: adminIdA,
        cancelReason: "   ",
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_transactions_cancellation_check" },
    });

    await expect(
      connection.db.insert(cashCategories).values({
        orgId: orgA,
        groupId: groupA,
        type: "income",
        name: "   ",
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_categories_name_not_blank" },
    });
    await expect(
      connection.db.insert(cashCategories).values({
        orgId: orgA,
        groupId: groupA,
        type: "income",
        name: `Arsip Tanpa Alasan ${randomUUID().slice(0, 6)}`,
        archivedAt: new Date(),
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_categories_archive_check" },
    });
    await expect(
      connection.db.insert(cashCategories).values({
        orgId: orgA,
        groupId: groupA,
        type: "income",
        name: `Alasan Tanpa Arsip ${randomUUID().slice(0, 6)}`,
        archiveReason: "Alasan",
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_categories_archive_check" },
    });
    await expect(
      connection.db.insert(cashCategories).values({
        orgId: orgA,
        groupId: groupOther,
        type: "income",
        name: `Kelompok RT Lain ${randomUUID().slice(0, 6)}`,
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "cash_categories_org_id_group_id_fk" },
    });
  });

  it("membagi transaksi bertanggal sama tanpa mengulang baris", async () => {
    const category = await createCategory(tokenA, "Uji Halaman", "income");
    const scope = groupScoped(orgA, groupA);
    await connection.db.insert(cashTransactions).values(
      Array.from({ length: 26 }, () => scope.values(cashTransactions, {
        type: "income" as const, categoryId: category.id, amount: 1000,
        transactionDate: "2026-01-10", description: "Uji halaman", createdBy: adminIdA,
      })),
    );
    const filter = { type: "income", categoryId: category.id };
    const first = readResult(await listTransactionPage(filter));
    const last = readResult(await listTransactionPage({ ...filter, page: 2 }));
    expect(first.hasNext).toBe(true);
    expect(first.rows).toHaveLength(25);
    expect(last.hasNext).toBe(false);
    expect(last.rows).toHaveLength(1);
    expect(new Set([...first.rows, ...last.rows].map(row => row.id)).size).toBe(26);
  });

  it("memfilter dan membagi rekap tanpa mengubah ringkasan atau batas kelompok", async () => {
    const category = await addCategory(orgA, groupA, "kas_rutin");
    const search = "Gang 100%_Uji";
    const scope = groupScoped(orgA, groupA);
    await connection.db.insert(residents).values(Array.from({ length: 26 }, () =>
      scope.values(residents, { name: "Nama Sama", age: 32, address: search }),
    ));
    const input = { year: 2024, categoryId: category.id, search };
    const first = readResult(await loadTrackingPage(input));
    const last = readResult(await loadTrackingPage({ ...input, page: 99 }));
    expect(first).toMatchObject({ pages: 2, page: 1, lunasCount: 0, arrearsCount: 0 });
    expect(first.rows).toHaveLength(25);
    expect(last.page).toBe(2);
    expect(last.rows).toHaveLength(1);
    expect(new Set([...first.rows, ...last.rows].map(row => row.residentId)).size).toBe(26);

    const focusId = last.rows[0].residentId;
    for (const amount of [5000, 10000, 20000]) {
      const payment = readResult(await createTransaction(tokenA, {
        type: "kas_rutin", categoryId: category.id, residentId: focusId,
        transactionDate: "2025-01-02", periodMonth: "2024-12", amount,
      }));
      if (amount === 20000) {
        readResult(await cancelCashTransaction({ id: payment.id, reason: "Salah nominal" }));
      }
    }
    const unpaid = readResult(await loadTrackingPage({ ...input, status: "unpaid" }));
    expect(unpaid.rows).toHaveLength(25);
    expect(unpaid).toMatchObject({
      totalCollected: 15000, nominal: 10000, transactionCount: 2,
      lunasCount: 1, arrearsCount: first.residentCount - 1, pages: 1,
      startMonth: "2024-12", startSource: "transaction",
    });
    const paid = readResult(await loadTrackingPage({ ...input, status: "paid" }));
    expect(paid.rows).toHaveLength(1);
    expect(paid.rows[0].payments[11]).toBe(15000);
    expect(readResult(await loadTrackingPage({ ...input, focusId })).page).toBe(2);
    const focused = readResult(await loadTrackingPage({ ...input, focusId, status: "unpaid" }));
    expect(focused.resetFilters).toBe(true);
    expect(focused.rows.some(row => row.residentId === focusId)).toBe(true);
    expect(readResult(await loadTrackingPage({ ...input, search: "Tidak cocok" })))
      .toMatchObject({ rows: [], totalCollected: 15000, pages: 0 });
    for (const token of [tokenOther, tokenGroupB]) {
      cookie.value = token;
      expect(readResult(await loadTrackingPage({ ...input, focusId })))
        .toMatchObject({ rows: [], totalCollected: 0, residentCount: 0 });
    }
    cookie.value = tokenNoAccess;
    await expect(loadTrackingPage(input)).resolves.toMatchObject(forbidden);
  });

  it("menyamakan ringkasan SQL, filter lintas halaman, dan status bulanan saat Jakarta berganti bulan", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-02-28T17:30:00Z"));
    try {
      const org = await register("paritas");
      cookie.value = org.sessionToken;
      const [group] = await connection.db.select().from(groups)
        .where(scoped(org.orgId).where(groups)).orderBy(groups.type);
      const scope = groupScoped(org.orgId, group.id);
      const people = await connection.db.insert(residents).values(Array.from({ length: 27 }, (_, i) =>
        scope.values(residents, { name: `Warga Paritas ${String(i).padStart(2, "0")}`, age: 30 }),
      )).returning();
      const [a, b] = people;
      const archived = people[26];
      const category = await addCategory(org.orgId, group.id, "kas_rutin");
      const transactions: TrackingTransaction[] = [];

      async function compare(startMonth: string | null, active = people) {
        const expected = buildCashTracking({
          year: 2026, today: "2026-03-01", residents: active, transactions, startMonth,
        });
        for (const status of ["all", "paid", "unpaid"] as const) {
          const wanted = expected.rows.filter(row =>
            status === "all" || (status === "paid" ? row.isLunas : row.arrears > 0));
          const ids: string[] = [];
          let page = 1;
          while (true) {
            const actual = readResult(await loadTrackingPage({ year: 2026, categoryId: category.id, status, page }));
            expect(actual).toMatchObject({
              residentCount: active.length, nominal: expected.nominal, startMonth: expected.startMonth,
              startSource: expected.startSource, transactionCount: expected.transactionCount,
              totalCollected: expected.totalCollected, paidCurrentMonth: expected.paidCurrentMonth,
              arrearsCount: expected.arrearsCount, lunasCount: expected.lunasCount,
              pages: Math.ceil(wanted.length / 25),
            });
            for (const row of actual.rows) {
              const reference = wanted.find(item => item.residentId === row.residentId)!;
              expect(row).toMatchObject({ payments: reference.cells.map(cell => cell.totalPaid),
                dueCount: reference.dueCount, arrears: reference.arrears, isLunas: reference.isLunas });
              ids.push(row.residentId);
            }
            if (page >= actual.pages) break;
            page++;
          }
          expect(ids.sort()).toEqual(wanted.map(row => row.residentId).sort());
        }
        return expected;
      }

      expect(await compare(null)).toMatchObject({ startMonth: null, arrearsCount: 0, lunasCount: 0 });
      async function deposit(residentId: string, month: string, amount: number, cancel = false) {
        const input = { residentId, transactionDate: "2026-03-01", periodMonth: month, amount };
        const payment = readResult(await createTransaction(org.sessionToken, {
          ...input, type: "kas_rutin", categoryId: category.id,
        }));
        if (cancel) readResult(await cancelCashTransaction({ id: payment.id, reason: "Setoran ganda" }));
        transactions.push({ ...input, cancelledAt: cancel ? new Date() : null });
      }
      await deposit(a.id, "2026-02", 10000);
      await deposit(a.id, "2026-02", 5000, true);
      await deposit(archived.id, "2026-02", 3000);
      await connection.db.update(residents).set({ archivedAt: new Date(), archiveReason: "Pindah" })
        .where(scope.where(residents, eq(residents.id, archived.id)));
      const active = people.slice(0, 26);
      expect(await compare(null, active)).toMatchObject({ startMonth: "2026-02", lunasCount: 1 });
      await connection.db.update(cashCategories).set({ metadata: { duesStartMonth: "2026-01" } })
        .where(scope.where(cashCategories, eq(cashCategories.id, category.id)));
      expect((await compare("2026-01", active)).arrearsCount).toBe(26);
      await deposit(a.id, "2026-01", 10000);
      await deposit(b.id, "2026-03", 7000);
      const result = await compare("2026-01", active);
      expect(result).toMatchObject({ totalCollected: 30000, transactionCount: 4,
        paidCurrentMonth: 1, lunasCount: 1, arrearsCount: 25 });
      expect(result.rows.filter(row => row.isLunas).map(row => row.residentId)).toEqual([a.id]);
      expect(result.rows.find(row => row.residentId === a.id)?.cells[2].status).toBe("current");
    } finally {
      vi.useRealTimers();
    }
  });
});
