import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { setDatabaseForTests, type DatabaseConnection } from "@/db";
import {
  auditLogs,
  groups,
  periods,
  positions,
  residents,
  rolePermissions,
  roles,
  users,
} from "@/db/schema";
import type { ActionResult } from "@/lib/errors";
import type { Permission } from "@/lib/permissions";
import { groupScoped, scoped } from "@/lib/scope";
import { insertSession } from "@/lib/session";
import { requireTestDatabase } from "@/test/db";
import { createOrganizationFixture } from "@/test/organizations";
import {
  createTemporaryDatabase,
  dropTemporaryDatabase,
} from "@/test/temporary-database";
import {
  archivePosition,
  assignPositionHolder,
  createPeriod,
  createPosition,
  updatePeriod,
  updatePosition,
} from "./actions";
import { computeEffectiveLayers } from "./layers";
import { todayIsoDate } from "./period";
import { getStructureOverview, listStructurePeriods } from "./queries";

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

function readResult<T>(result: ActionResult<T>): T {
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

function expectFailure(
  result: ActionResult<unknown>,
  code: string,
) {
  return expect(result).toMatchObject({ ok: false, code });
}

describeWithDatabase("aksi dan pembacaan Struktur", () => {
  let connection: DatabaseConnection;
  let databaseName = "";

  let orgAId = "";
  let orgBId = "";
  let groupABapak = "";
  let groupAIbu = "";
  let groupBBapak = "";

  let tokenAdminA = "";
  let tokenIbuA = "";
  let tokenOtherOrg = "";
  let tokenViewer = "";
  let tokenNoAccess = "";
  let tokenEditor = "";

  let residentABapak = "";
  let residentABapak2 = "";
  let residentAIbu = "";
  let residentBBapak = "";
  let residentArchivedA = "";
  let residentHistoryA = "";

  const today = todayIsoDate();
  const currentYear = Number(today.slice(0, 4));
  const activeStart = `${currentYear}-01-01`;
  const activeEnd = `${currentYear + 1}-12-31`;
  const oldStart = `${currentYear - 1}-01-01`;
  const oldEnd = `${currentYear - 1}-12-31`;
  const upcomingStart = `${currentYear + 2}-01-01`;
  const upcomingEnd = `${currentYear + 3}-12-31`;

  async function createAccount(
    orgId: string,
    groupId: string,
    roleName: string,
  ) {
    const scope = groupScoped(orgId, groupId);
    const [role] = await connection.db
      .select({ id: roles.id })
      .from(roles)
      .where(scope.where(roles, eq(roles.name, roleName)));
    if (!role) throw new Error(`Peran ${roleName} tidak ditemukan.`);
    const [user] = await connection.db
      .insert(users)
      .values(
        scope.values(users, {
          roleId: role.id,
          name: `Pengurus ${roleName}`,
          username: `uji-struktur-${randomUUID().slice(0, 12)}`,
          passwordHash: "hash-fiktif",
        }),
      )
      .returning({ id: users.id });
    return {
      token: (await insertSession(connection.db, user.id, orgId)).token,
      userId: user.id,
    };
  }

  async function createRoleAccount(
    orgId: string,
    groupId: string,
    permissions: Permission[],
  ) {
    const scope = groupScoped(orgId, groupId);
    const [role] = await connection.db
      .insert(roles)
      .values(
        scope.values(roles, {
          name: `Peran Struktur ${randomUUID().slice(0, 8)}`,
          isDefaultAdmin: false,
        }),
      )
      .returning({ id: roles.id });

    if (permissions.length > 0) {
      await connection.db.insert(rolePermissions).values(
        permissions.map((permission) =>
          scope.values(rolePermissions, {
            roleId: role.id,
            module: permission.module,
            action: permission.action,
          }),
        ),
      );
    }

    const [user] = await connection.db
      .insert(users)
      .values(
        scope.values(users, {
          roleId: role.id,
          name: "Pengguna Uji Struktur",
          username: `struktur-${randomUUID().slice(0, 12)}`,
          passwordHash: "hash-fiktif",
        }),
      )
      .returning({ id: users.id });
    const session = await insertSession(connection.db, user.id, orgId);
    return session.token;
  }

  async function createResidentRow(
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
          age: 40,
          address: "Gang Uji",
        }),
      )
      .returning({ id: residents.id });

    if (options.archived) {
      await connection.db
        .update(residents)
        .set({
          archivedAt: new Date(),
          archiveReason: "Pindah domisili.",
          updatedAt: new Date(),
        })
        .where(scope.where(residents, eq(residents.id, row.id)));
    }

    return row.id;
  }

  async function archiveResidentRow(
    orgId: string,
    groupId: string,
    residentId: string,
  ) {
    const scope = groupScoped(orgId, groupId);
    await connection.db
      .update(residents)
      .set({
        archivedAt: new Date(),
        archiveReason: "Tidak lagi aktif.",
        updatedAt: new Date(),
      })
      .where(scope.where(residents, eq(residents.id, residentId)));
  }

  beforeAll(async () => {
    const temporary = await createTemporaryDatabase(
      testDatabaseUrl as string,
      "simrt_struktur",
    );
    connection = temporary.connection;
    databaseName = temporary.databaseName;
    setDatabaseForTests(connection);

    const first = await createOrganizationFixture(connection.db, {
      orgName: "RT Struktur Pertama",
      slug: `rt-struktur-${randomUUID().slice(0, 8)}`,
      rt: "031",
      rw: "032",
      admin: {
        name: "Admin Struktur A",
        username: `admin-struktur-${randomUUID().slice(0, 8)}`,
      },
    });
    const second = await createOrganizationFixture(connection.db, {
      orgName: "RT Struktur Kedua",
      slug: `rt-struktur-${randomUUID().slice(0, 8)}`,
      rt: "041",
      rw: "042",
      admin: {
        name: "Admin Struktur B",
        username: `admin-struktur-${randomUUID().slice(0, 8)}`,
      },
    });

    orgAId = first.orgId;
    orgBId = second.orgId;
    tokenAdminA = first.sessionToken;
    tokenOtherOrg = second.sessionToken;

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

    tokenIbuA = (await createAccount(orgAId, groupAIbu, "Sekretaris")).token;
    tokenViewer = (await createAccount(orgAId, groupABapak, "Bendahara")).token;
    tokenNoAccess = await createRoleAccount(orgAId, groupABapak, []);
    tokenEditor = await createRoleAccount(orgAId, groupABapak, [
      { module: "struktur", action: "lihat" },
      { module: "struktur", action: "tambah" },
      { module: "struktur", action: "ubah" },
    ]);

    residentABapak = await createResidentRow(
      orgAId,
      groupABapak,
      "Budi Santoso",
    );
    residentABapak2 = await createResidentRow(
      orgAId,
      groupABapak,
      "Siti Aminah",
    );
    residentArchivedA = await createResidentRow(
      orgAId,
      groupABapak,
      "Warga Arsip",
      { archived: true },
    );
    residentHistoryA = await createResidentRow(
      orgAId,
      groupABapak,
      "Bendahara Historis",
    );
    residentAIbu = await createResidentRow(orgAId, groupAIbu, "Dewi Lestari");
    residentBBapak = await createResidentRow(orgBId, groupBBapak, "Rudi Hartono");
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

  it("memvalidasi periode, hierarki, pemegang, arsip, riwayat, dan audit", async () => {
    const invalidPeriod = await createPeriod({
      name: "Periode Terbalik",
      startDate: activeEnd,
      endDate: activeStart,
    });
    expect(invalidPeriod).toMatchObject({
      ok: false,
      code: "VALIDATION",
      fieldErrors: {
        endDate: ["Tanggal selesai tidak boleh mendahului tanggal mulai."],
      },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    const oldPeriod = readResult(
      await createPeriod({
        name: "Kepengurusan Lama",
        startDate: oldStart,
        endDate: oldEnd,
      }),
    );
    const oldPosition = readResult(
      await createPosition({
        periodId: oldPeriod.id,
        name: "Ketua Lama",
        parentId: "",
        residentId: residentABapak2,
      }),
    );

    const activePeriod = readResult(
      await createPeriod({
        name: "Kepengurusan Aktif",
        startDate: activeStart,
        endDate: activeEnd,
        orgId: orgBId,
        groupId: groupBBapak,
      }),
    );
    const upcomingPeriod = readResult(
      await createPeriod({
        name: "Kepengurusan Mendatang",
        startDate: upcomingStart,
        endDate: upcomingEnd,
      }),
    );

    const [storedPeriod] = await connection.db
      .select({
        orgId: periods.orgId,
        groupId: periods.groupId,
        name: periods.name,
      })
      .from(periods)
      .where(eq(periods.id, activePeriod.id));
    expect(storedPeriod).toEqual({
      orgId: orgAId,
      groupId: groupABapak,
      name: "Kepengurusan Aktif",
    });

    const invalidUpdate = await updatePeriod({
      id: activePeriod.id,
      name: "Kepengurusan Aktif",
      startDate: activeEnd,
      endDate: activeStart,
    });
    expectFailure(invalidUpdate, "VALIDATION");

    const updatedPeriod = readResult(
      await updatePeriod({
        id: activePeriod.id,
        name: "Kepengurusan Aktif 2026",
        startDate: activeStart,
        endDate: activeEnd,
      }),
    );
    expect(updatedPeriod).toEqual({ id: activePeriod.id });

    expect(
      readResult(await getStructureOverview({})).selectedPeriod?.id,
    ).toBe(activePeriod.id);

    const root = readResult(
      await createPosition({
        periodId: activePeriod.id,
        name: "Ketua",
        parentId: "",
        residentId: residentABapak,
      }),
    );
    const child = readResult(
      await createPosition({
        periodId: activePeriod.id,
        name: "Wakil Ketua",
        parentId: root.id,
        residentId: residentABapak2,
      }),
    );
    const grandchild = readResult(
      await createPosition({
        periodId: activePeriod.id,
        name: "Sekretaris",
        parentId: child.id,
        residentId: "",
      }),
    );

    const inspect = readResult(
      await getStructureOverview({ periodId: activePeriod.id }),
    );
    expect(inspect.selectedPeriod?.id).toBe(activePeriod.id);
    expect(inspect.positions).toHaveLength(3);
    expect(inspect.positions.find((row) => row.id === grandchild.id)).toMatchObject({
      name: "Sekretaris",
      parentId: child.id,
      residentId: null,
      residentName: null,
    });

    mocks.revalidatePath.mockClear();
    expectFailure(
      await updatePosition({
        id: root.id,
        name: "Ketua",
        parentId: root.id,
        residentId: residentABapak,
      }),
      "INVALID_PARENT",
    );
    expectFailure(
      await updatePosition({
        id: root.id,
        name: "Ketua",
        parentId: child.id,
        residentId: residentABapak,
      }),
      "HIERARCHY_CYCLE",
    );
    expectFailure(
      await updatePosition({
        id: root.id,
        name: "Ketua",
        parentId: grandchild.id,
        residentId: residentABapak,
      }),
      "HIERARCHY_CYCLE",
    );
    expectFailure(
      await updatePosition({
        id: root.id,
        name: "Ketua",
        parentId: oldPosition.id,
        residentId: residentABapak,
      }),
      "INVALID_PARENT",
    );
    expectFailure(
      await createPosition({
        periodId: activePeriod.id,
        name: "Bawahan Lintas Periode",
        parentId: oldPosition.id,
        residentId: "",
      }),
      "INVALID_PARENT",
    );
    expectFailure(
      await createPosition({
        periodId: activePeriod.id,
        name: "Pemegang Arsip",
        parentId: "",
        residentId: residentArchivedA,
      }),
      "INVALID_RESIDENT",
    );
    expectFailure(
      await assignPositionHolder({
        id: root.id,
        residentId: residentArchivedA,
      }),
      "INVALID_RESIDENT",
    );
    expectFailure(
      await assignPositionHolder({
        id: root.id,
        residentId: residentAIbu,
      }),
      "INVALID_RESIDENT",
    );
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    expectFailure(
      await archivePosition({ id: root.id, reason: " " }),
      "VALIDATION",
    );

    const archivedParent = readResult(
      await createPosition({
        periodId: activePeriod.id,
        name: "Staf Lama",
        parentId: "",
        residentId: "",
      }),
    );
    expect(
      readResult(
        await archivePosition({
          id: archivedParent.id,
          reason: "Tidak lagi menjabat.",
        }),
      ),
    ).toEqual({ id: archivedParent.id });

    expectFailure(
      await createPosition({
        periodId: activePeriod.id,
        name: "Bawahan Jabatan Arsip",
        parentId: archivedParent.id,
        residentId: "",
      }),
      "INVALID_PARENT",
    );

    expect(
      readResult(
        await assignPositionHolder({
          id: grandchild.id,
          residentId: residentABapak2,
        }),
      ),
    ).toEqual({ id: grandchild.id });
    expect(
      readResult(
        await assignPositionHolder({
          id: grandchild.id,
          residentId: "",
        }),
      ),
    ).toEqual({ id: grandchild.id });
    expect(
      readResult(await getStructureOverview({ periodId: activePeriod.id }))
        .positions.find((row) => row.id === grandchild.id)?.residentId,
    ).toBeNull();

    const historical = readResult(
      await createPosition({
        periodId: activePeriod.id,
        name: "Bendahara",
        parentId: root.id,
        residentId: residentHistoryA,
      }),
    );
    await archiveResidentRow(orgAId, groupABapak, residentHistoryA);

    const afterResidentArchive = readResult(
      await getStructureOverview({ periodId: activePeriod.id }),
    );
    expect(
      afterResidentArchive.positions.find((row) => row.id === historical.id),
    ).toMatchObject({
      residentId: residentHistoryA,
      residentName: "Bendahara Historis",
      residentArchivedAt: expect.any(Date),
    });
    expect(
      afterResidentArchive.activeResidents.map((row) => row.id),
    ).not.toContain(residentHistoryA);

    expect(
      readResult(
        await updatePosition({
          id: historical.id,
          name: "Bendahara Umum",
          parentId: root.id,
          residentId: residentHistoryA,
        }),
      ),
    ).toEqual({ id: historical.id });
    expect(
      readResult(await getStructureOverview({ periodId: activePeriod.id }))
        .positions.find((row) => row.id === historical.id),
    ).toMatchObject({
      name: "Bendahara Umum",
      residentId: residentHistoryA,
    });

    expectFailure(
      await archivePosition({ id: child.id, reason: "Bawahan masih ada." }),
      "HAS_ACTIVE_SUBORDINATES",
    );

    expect(
      readResult(
        await updatePosition({
          id: grandchild.id,
          name: "Sekretaris",
          parentId: "",
          residentId: "",
        }),
      ),
    ).toEqual({ id: grandchild.id });

    const archiveReason = "Digantikan pengurus baru.";
    expect(
      readResult(
        await archivePosition({ id: child.id, reason: archiveReason }),
      ),
    ).toEqual({ id: child.id });

    const [storedArchived] = await connection.db
      .select({
        archivedAt: positions.archivedAt,
        archiveReason: positions.archiveReason,
      })
      .from(positions)
      .where(eq(positions.id, child.id));
    expect(storedArchived.archiveReason).toBe(archiveReason);
    expect(storedArchived.archivedAt).toBeInstanceOf(Date);

    const afterArchive = readResult(
      await getStructureOverview({ periodId: activePeriod.id }),
    );
    expect(afterArchive.positions.map((row) => row.id)).not.toContain(child.id);
    expect(afterArchive.archivedPositions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: child.id,
          name: "Wakil Ketua",
          archiveReason,
          archivedAt: expect.any(Date),
        }),
      ]),
    );

    expectFailure(
      await updatePosition({
        id: child.id,
        name: "Wakil Ketua",
        parentId: root.id,
        residentId: residentABapak2,
      }),
      "NOT_FOUND",
    );
    expectFailure(
      await archivePosition({ id: child.id, reason: archiveReason }),
      "NOT_FOUND",
    );

    const history = readResult(
      await getStructureOverview({ periodId: oldPeriod.id }),
    );
    expect(history.positions.map((row) => row.id)).toEqual([oldPosition.id]);
    expect(history.positions[0]).toMatchObject({
      name: "Ketua Lama",
      residentId: residentABapak2,
    });
    expect(history.periods.map((row) => row.id)).toEqual(
      expect.arrayContaining([oldPeriod.id, activePeriod.id, upcomingPeriod.id]),
    );

    const audit = await connection.db
      .select({
        action: auditLogs.action,
        module: auditLogs.module,
        entityType: auditLogs.entityType,
      })
      .from(auditLogs)
      .where(scoped(orgAId).where(auditLogs, eq(auditLogs.module, "struktur")));
    const actions = new Set(audit.map((row) => row.action));
    expect(actions).toEqual(
      new Set([
        "struktur.periode.tambah",
        "struktur.periode.ubah",
        "struktur.jabatan.tambah",
        "struktur.jabatan.ubah",
        "struktur.jabatan.arsip",
      ]),
    );
    expect(audit).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: "struktur.periode.tambah",
          entityType: "periode",
        }),
        expect.objectContaining({
          action: "struktur.jabatan.arsip",
          entityType: "jabatan",
        }),
      ]),
    );
    expect(
      mocks.revalidatePath.mock.calls.every(([path]) => path === "/struktur"),
    ).toBe(true);
    expect(mocks.revalidatePath.mock.calls.length).toBeGreaterThan(0);
  });

  it("mencegah siklus saat dua perubahan hierarki berjalan paralel", async () => {
    const period = readResult(
      await createPeriod({
        name: "Periode Uji Paralel",
        startDate: activeStart,
        endDate: activeEnd,
      }),
    );
    const first = readResult(
      await createPosition({
        periodId: period.id,
        name: "Jabatan A",
        parentId: "",
        residentId: "",
      }),
    );
    const second = readResult(
      await createPosition({
        periodId: period.id,
        name: "Jabatan B",
        parentId: "",
        residentId: "",
      }),
    );

    mocks.revalidatePath.mockClear();
    const results = await Promise.all([
      updatePosition({
        id: first.id,
        name: "Jabatan A",
        parentId: second.id,
        residentId: "",
      }),
      updatePosition({
        id: second.id,
        name: "Jabatan B",
        parentId: first.id,
        residentId: "",
      }),
    ]);

    const successes = results.filter((result) => result.ok);
    const failures = results.filter((result) => !result.ok);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expectFailure(failures[0]!, "HIERARCHY_CYCLE");

    const rows = await connection.db
      .select({ id: positions.id, parentId: positions.parentId })
      .from(positions)
      .where(
        groupScoped(orgAId, groupABapak).where(
          positions,
          eq(positions.periodId, period.id),
        ),
      );
    const edges = rows.filter(
      (row) =>
        (row.id === first.id && row.parentId === second.id) ||
        (row.id === second.id && row.parentId === first.id),
    );
    expect(edges).toHaveLength(1);
    expect(mocks.revalidatePath.mock.calls).toEqual([["/struktur"]]);
  });

  it("menerapkan mode layer otomatis, layer manual, perubahan atasan, dan menolak layer manual bawahan yang tidak valid", async () => {
    const period = readResult(
      await createPeriod({
        name: "Periode Uji Layer",
        startDate: activeStart,
        endDate: activeEnd,
      }),
    );

    async function readLayers() {
      const overview = readResult(
        await getStructureOverview({ periodId: period.id }),
      );
      return {
        overview,
        layers: computeEffectiveLayers(overview.positions),
      };
    }

    const root = readResult(
      await createPosition({
        periodId: period.id,
        name: "Ketua Otomatis",
        parentId: "",
        residentId: "",
      }),
    );
    const child = readResult(
      await createPosition({
        periodId: period.id,
        name: "Wakil Otomatis",
        parentId: root.id,
        residentId: "",
      }),
    );
    const grandchild = readResult(
      await createPosition({
        periodId: period.id,
        name: "Sekretaris Otomatis",
        parentId: child.id,
        residentId: "",
      }),
    );

    const autoState = await readLayers();
    expect(autoState.layers.get(root.id)).toBe(1);
    expect(autoState.layers.get(child.id)).toBe(2);
    expect(autoState.layers.get(grandchild.id)).toBe(3);
    expect(
      autoState.overview.positions.filter(
        (row) => row.layer !== null,
      ),
    ).toEqual([]);

    const [storedAuto] = await connection.db
      .select({ layer: positions.layer })
      .from(positions)
      .where(eq(positions.id, root.id));
    expect(storedAuto.layer).toBeNull();

    const manualOne = readResult(
      await createPosition({
        periodId: period.id,
        name: "Ketua Manual Layer 1",
        parentId: "",
        residentId: "",
        layer: 1,
      }),
    );
    const manualFour = readResult(
      await createPosition({
        periodId: period.id,
        name: "Seksi Khusus Layer 4",
        parentId: root.id,
        residentId: "",
        layer: 4,
      }),
    );
    const autoUnderManual = readResult(
      await createPosition({
        periodId: period.id,
        name: "Anggota di Bawah Layer 4",
        parentId: manualFour.id,
        residentId: "",
      }),
    );

    const manualState = await readLayers();
    expect(manualState.layers.get(manualOne.id)).toBe(1);
    expect(manualState.layers.get(manualFour.id)).toBe(4);
    expect(manualState.layers.get(autoUnderManual.id)).toBe(5);
    expect(
      manualState.overview.positions.find((row) => row.id === manualFour.id)
        ?.layer,
    ).toBe(4);
    expect(
      manualState.overview.positions.find(
        (row) => row.id === autoUnderManual.id,
      )?.layer,
    ).toBeNull();

    expectFailure(
      await createPosition({
        periodId: period.id,
        name: "Layer 1 Dengan Atasan",
        parentId: root.id,
        residentId: "",
        layer: 1,
      }),
      "INVALID_LAYER",
    );
    expectFailure(
      await createPosition({
        periodId: period.id,
        name: "Layer 2 Tanpa Atasan",
        parentId: "",
        residentId: "",
        layer: 2,
      }),
      "INVALID_LAYER",
    );
    expectFailure(
      await createPosition({
        periodId: period.id,
        name: "Atasan Tidak Lebih Rendah",
        parentId: manualFour.id,
        residentId: "",
        layer: 4,
      }),
      "INVALID_LAYER",
    );

    const branchRootA = readResult(
      await createPosition({
        periodId: period.id,
        name: "Cabang A",
        parentId: "",
        residentId: "",
      }),
    );
    const branchA = readResult(
      await createPosition({
        periodId: period.id,
        name: "Koordinator A",
        parentId: branchRootA.id,
        residentId: "",
      }),
    );
    const branchAChild = readResult(
      await createPosition({
        periodId: period.id,
        name: "Anggota A",
        parentId: branchA.id,
        residentId: "",
      }),
    );
    const branchRootB = readResult(
      await createPosition({
        periodId: period.id,
        name: "Cabang B",
        parentId: "",
        residentId: "",
      }),
    );
    const branchB = readResult(
      await createPosition({
        periodId: period.id,
        name: "Koordinator B",
        parentId: branchRootB.id,
        residentId: "",
      }),
    );

    readResult(
      await updatePosition({
        id: branchA.id,
        name: "Koordinator A",
        parentId: branchB.id,
        residentId: "",
      }),
    );

    const changedParentState = await readLayers();
    expect(changedParentState.layers.get(branchA.id)).toBe(3);
    expect(changedParentState.layers.get(branchAChild.id)).toBe(4);
    expect(changedParentState.layers.get(branchB.id)).toBe(2);

    const leaderOne = readResult(
      await createPosition({
        periodId: period.id,
        name: "Pemimpin Layer Uji",
        parentId: "",
        residentId: "",
      }),
    );
    const leaderTwo = readResult(
      await createPosition({
        periodId: period.id,
        name: "Pemimpin Lain",
        parentId: "",
        residentId: "",
      }),
    );
    const coordinatorOne = readResult(
      await createPosition({
        periodId: period.id,
        name: "Koordinator Uji",
        parentId: leaderOne.id,
        residentId: "",
      }),
    );
    const coordinatorTwo = readResult(
      await createPosition({
        periodId: period.id,
        name: "Koordinator Lain",
        parentId: leaderTwo.id,
        residentId: "",
      }),
    );
    const manualStaff = readResult(
      await createPosition({
        periodId: period.id,
        name: "Staf Manual",
        parentId: coordinatorOne.id,
        residentId: "",
        layer: 3,
      }),
    );
    const manualAssistant = readResult(
      await createPosition({
        periodId: period.id,
        name: "Asisten Manual",
        parentId: manualStaff.id,
        residentId: "",
        layer: 4,
      }),
    );

    const invalidCoordinatorParent = await updatePosition({
      id: coordinatorOne.id,
      name: "Koordinator Uji",
      parentId: coordinatorTwo.id,
      residentId: "",
    });
    expectFailure(invalidCoordinatorParent, "INVALID_SUBORDINATE_LAYER");
    expect(invalidCoordinatorParent).toMatchObject({
      error: expect.stringContaining("Staf Manual"),
    });

    const invalidStaffLayer = await updatePosition({
      id: manualStaff.id,
      name: "Staf Manual",
      parentId: leaderTwo.id,
      residentId: "",
      layer: 4,
    });
    expectFailure(invalidStaffLayer, "INVALID_SUBORDINATE_LAYER");
    expect(invalidStaffLayer).toMatchObject({
      error: expect.stringContaining("Asisten Manual"),
    });

    const [storedCoordinator] = await connection.db
      .select({ parentId: positions.parentId })
      .from(positions)
      .where(eq(positions.id, coordinatorOne.id));
    expect(storedCoordinator.parentId).toBe(leaderOne.id);

    const [storedStaff] = await connection.db
      .select({
        parentId: positions.parentId,
        layer: positions.layer,
        name: positions.name,
      })
      .from(positions)
      .where(eq(positions.id, manualStaff.id));
    expect(storedStaff).toEqual({
      parentId: coordinatorOne.id,
      layer: 3,
      name: "Staf Manual",
    });

    readResult(
      await updatePosition({
        id: manualStaff.id,
        name: "Staf Manual",
        parentId: coordinatorOne.id,
        residentId: "",
        layer: "auto",
      }),
    );
    const autoAgainState = await readLayers();
    expect(autoAgainState.layers.get(manualStaff.id)).toBe(3);
    expect(autoAgainState.layers.get(manualAssistant.id)).toBe(4);
    expect(
      autoAgainState.overview.positions.find(
        (row) => row.id === manualStaff.id,
      )?.layer,
    ).toBeNull();
  });

  it("mengisolasi periode, jabatan, pemegang, dan semua aksi untuk dua kelompok dan dua RT", async () => {
    const identities = [
      {
        token: tokenAdminA,
        orgId: orgAId,
        groupId: groupABapak,
        residentId: residentABapak,
        label: "A-Bapak",
      },
      {
        token: tokenIbuA,
        orgId: orgAId,
        groupId: groupAIbu,
        residentId: residentAIbu,
        label: "A-Ibu",
      },
      {
        token: tokenOtherOrg,
        orgId: orgBId,
        groupId: groupBBapak,
        residentId: residentBBapak,
        label: "B-Bapak",
      },
    ];

    const entries: {
      token: string;
      periodId: string;
      positionId: string;
      residentId: string;
    }[] = [];

    for (const [index, identity] of identities.entries()) {
      mocks.cookie.value = identity.token;
      const period = readResult(
        await createPeriod({
          name: `Periode Isolasi ${identity.label}`,
          startDate: activeStart,
          endDate: activeEnd,
          orgId: orgBId,
          groupId: groupBBapak,
        }),
      );
      const position = readResult(
        await createPosition({
          periodId: period.id,
          name: `Ketua Isolasi ${index}`,
          parentId: "",
          residentId: identity.residentId,
          orgId: orgBId,
          groupId: groupBBapak,
        }),
      );
      entries.push({
        token: identity.token,
        periodId: period.id,
        positionId: position.id,
        residentId: identity.residentId,
      });
    }

    mocks.revalidatePath.mockClear();
    const absentId = randomUUID();

    for (const own of entries) {
      mocks.cookie.value = own.token;
      const ownOverview = readResult(await getStructureOverview({}));
      const ownPeriodIds = ownOverview.periods.map((row) => row.id);
      const ownPositionIds = ownOverview.positions.map((row) => row.id);
      const ownResidentIds = ownOverview.activeResidents.map((row) => row.id);
      expect(ownPeriodIds).toContain(own.periodId);
      expect(ownPositionIds).toContain(own.positionId);
      expect(ownResidentIds).toContain(own.residentId);
      expect(
        readResult(await listStructurePeriods({})).map((row) => row.id),
      ).toContain(own.periodId);

      for (const other of entries.filter((entry) => entry !== own)) {
        expect(ownPeriodIds).not.toContain(other.periodId);
        expect(ownPositionIds).not.toContain(other.positionId);
        expect(ownResidentIds).not.toContain(other.residentId);
        expect(
          readResult(await listStructurePeriods({})).map((row) => row.id),
        ).not.toContain(other.periodId);

        expectFailure(
          await getStructureOverview({ periodId: other.periodId }),
          "NOT_FOUND",
        );
        for (const periodId of [other.periodId, absentId]) {
          expectFailure(
            await updatePeriod({
              id: periodId,
              name: "Percobaan Lintas",
              startDate: activeStart,
              endDate: activeEnd,
            }),
            "NOT_FOUND",
          );
          expectFailure(
            await createPosition({
              periodId,
              name: "Jabatan Lintas",
              parentId: "",
              residentId: "",
              layer: 1,
            }),
            "NOT_FOUND",
          );
        }

        for (const positionId of [other.positionId, absentId]) {
          expectFailure(
            await updatePosition({
              id: positionId,
              name: "Jabatan Lintas",
              parentId: "",
              residentId: "",
              layer: 4,
            }),
            "NOT_FOUND",
          );
          expectFailure(
            await assignPositionHolder({
              id: positionId,
              residentId: own.residentId,
            }),
            "NOT_FOUND",
          );
          expectFailure(
            await archivePosition({
              id: positionId,
              reason: "Percobaan lintas kelompok.",
            }),
            "NOT_FOUND",
          );
        }

        expectFailure(
          await createPosition({
            periodId: own.periodId,
            name: "Bawahan Lintas",
            parentId: other.positionId,
            residentId: "",
            layer: 4,
          }),
          "INVALID_PARENT",
        );
        expectFailure(
          await assignPositionHolder({
            id: own.positionId,
            residentId: other.residentId,
          }),
          "INVALID_RESIDENT",
        );
        expectFailure(
          await updatePosition({
            id: own.positionId,
            name: "Ketua Lintas",
            parentId: "",
            residentId: other.residentId,
          }),
          "INVALID_RESIDENT",
        );
      }
    }

    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("membatasi pengguna lihat-saja dan pengguna tanpa izin pada Server Action", async () => {
    mocks.cookie.value = tokenAdminA;
    const period = readResult(
      await createPeriod({
        name: "Periode Uji Izin",
        startDate: activeStart,
        endDate: activeEnd,
      }),
    );
    const position = readResult(
      await createPosition({
        periodId: period.id,
        name: "Ketua Uji Izin",
        parentId: "",
        residentId: residentABapak,
      }),
    );

    mocks.revalidatePath.mockClear();
    mocks.cookie.value = tokenViewer;
    expect(
      readResult(await getStructureOverview({ periodId: period.id }))
        .selectedPeriod?.id,
    ).toBe(period.id);
    expect(
      readResult(await listStructurePeriods({})).map((row) => row.id),
    ).toContain(period.id);

    for (const result of await Promise.all([
      createPeriod({
        name: "Periode Ditolak",
        startDate: activeStart,
        endDate: activeEnd,
      }),
      updatePeriod({
        id: period.id,
        name: "Periode Diubah",
        startDate: activeStart,
        endDate: activeEnd,
      }),
      createPosition({
        periodId: period.id,
        name: "Jabatan Ditolak",
        parentId: "",
        residentId: "",
        layer: 1,
      }),
      updatePosition({
        id: position.id,
        name: "Jabatan Diubah",
        parentId: "",
        residentId: residentABapak,
        layer: 1,
      }),
      assignPositionHolder({
        id: position.id,
        residentId: residentABapak2,
      }),
      archivePosition({
        id: position.id,
        reason: "Tidak boleh.",
      }),
    ])) {
      expectFailure(result, "FORBIDDEN");
    }
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    mocks.cookie.value = tokenNoAccess;
    expectFailure(await getStructureOverview({}), "FORBIDDEN");
    expectFailure(await listStructurePeriods({}), "FORBIDDEN");
    expectFailure(
      await createPeriod({
        name: "Periode Tanpa Akses",
        startDate: activeStart,
        endDate: activeEnd,
      }),
      "FORBIDDEN",
    );

    mocks.cookie.value = tokenEditor;
    const editorPeriod = readResult(
      await createPeriod({
        name: "Periode Editor",
        startDate: activeStart,
        endDate: activeEnd,
      }),
    );
    expect(
      readResult(
        await updatePeriod({
          id: editorPeriod.id,
          name: "Periode Editor Diubah",
          startDate: activeStart,
          endDate: activeEnd,
        }),
      ),
    ).toEqual({ id: editorPeriod.id });
    const editorPosition = readResult(
      await createPosition({
        periodId: editorPeriod.id,
        name: "Jabatan Editor",
        parentId: "",
        residentId: "",
      }),
    );
    expect(
      readResult(
        await createPosition({
          periodId: editorPeriod.id,
          name: "Jabatan Layer Editor",
          parentId: editorPosition.id,
          residentId: "",
          layer: 4,
        }),
      ),
    ).toEqual({ id: expect.any(String) });
    expect(
      readResult(
        await assignPositionHolder({
          id: editorPosition.id,
          residentId: residentABapak,
        }),
      ),
    ).toEqual({ id: editorPosition.id });
    mocks.revalidatePath.mockClear();
    expectFailure(
      await archivePosition({
        id: editorPosition.id,
        reason: "Editor tidak boleh mengarsipkan.",
      }),
      "FORBIDDEN",
    );
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("database menolak urutan tanggal terbalik dan kelompok milik RT lain", async () => {
    await expect(
      connection.db.insert(periods).values({
        orgId: orgAId,
        groupId: groupABapak,
        name: "Periode Invalid",
        startDate: activeEnd,
        endDate: activeStart,
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "periods_date_order_check" },
    });

    await expect(
      connection.db.insert(periods).values({
        orgId: orgAId,
        groupId: groupBBapak,
        name: "Periode Lintas RT",
        startDate: activeStart,
        endDate: activeEnd,
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "periods_org_id_group_id_fk" },
    });

    const [validPeriod] = await connection.db
      .insert(periods)
      .values({
        orgId: orgAId,
        groupId: groupABapak,
        name: "Periode FK",
        startDate: activeStart,
        endDate: activeEnd,
      })
      .returning({ id: periods.id });

    await expect(
      connection.db.insert(positions).values({
        orgId: orgAId,
        groupId: groupABapak,
        periodId: validPeriod.id,
        name: "Jabatan Lintas",
        residentId: residentAIbu,
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "positions_org_id_group_id_resident_id_fk" },
    });

    await expect(
      connection.db.insert(positions).values({
        orgId: orgAId,
        groupId: groupABapak,
        periodId: validPeriod.id,
        name: "Layer Manual Tanpa Atasan",
        layer: 2,
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "positions_layer_manual_parent_check" },
    });

    const [parent] = await connection.db
      .insert(positions)
      .values({
        orgId: orgAId,
        groupId: groupABapak,
        periodId: validPeriod.id,
        name: "Atasan Layer FK",
      })
      .returning({ id: positions.id });

    await expect(
      connection.db.insert(positions).values({
        orgId: orgAId,
        groupId: groupABapak,
        periodId: validPeriod.id,
        name: "Layer 1 Dengan Atasan",
        parentId: parent.id,
        layer: 1,
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "positions_layer_manual_parent_check" },
    });

    await expect(
      connection.db.insert(positions).values({
        orgId: orgAId,
        groupId: groupABapak,
        periodId: validPeriod.id,
        name: "Layer Nol",
        layer: 0,
      }),
    ).rejects.toThrow();
  });
});
