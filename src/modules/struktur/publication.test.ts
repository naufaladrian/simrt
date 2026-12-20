import { randomUUID } from "node:crypto";
import { eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { setDatabaseForTests, type DatabaseConnection } from "@/db";
import {
  auditLogs,
  groups,
  periods,
  positions,
  residents,
  roles,
  structurePublications,
  users,
} from "@/db/schema";
import type { ActionResult } from "@/lib/errors";
import { groupScoped, scoped } from "@/lib/scope";
import { insertSession } from "@/lib/session";
import { requireTestDatabase } from "@/test/db";
import { createOrganizationFixture } from "@/test/organizations";
import {
  createTemporaryDatabase,
  dropTemporaryDatabase,
} from "@/test/temporary-database";
import {
  createPeriod,
  createPosition,
  publishStructure,
  unpublishStructure,
  updatePosition,
} from "./actions";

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

function data<T>(result: ActionResult<T>): T {
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

describeWithDatabase("publikasi struktur", () => {
  let connection: DatabaseConnection;
  let databaseName = "";
  let orgAId = "";
  let orgBId = "";
  let groupABapak = "";
  let groupAIbu = "";
  let groupBBapak = "";
  let tokenAdminA = "";
  let tokenAdminAIbu = "";
  let tokenAdminB = "";
  let tokenWithoutPublish = "";

  beforeAll(async () => {
    const temporary = await createTemporaryDatabase(
      testDatabaseUrl as string,
      "simrt_struktur_publication",
    );
    connection = temporary.connection;
    databaseName = temporary.databaseName;
    setDatabaseForTests(connection);

    const fixtureA = await createOrganizationFixture(connection.db, {
      orgName: "RT Publikasi A",
      slug: `rt-publikasi-a-${randomUUID().slice(0, 8)}`,
      admin: { name: "Admin A", username: `admin-a-${randomUUID().slice(0, 8)}` },
    });
    const fixtureB = await createOrganizationFixture(connection.db, {
      orgName: "RT Publikasi B",
      slug: `rt-publikasi-b-${randomUUID().slice(0, 8)}`,
      admin: { name: "Admin B", username: `admin-b-${randomUUID().slice(0, 8)}` },
    });
    orgAId = fixtureA.orgId;
    orgBId = fixtureB.orgId;
    tokenAdminA = fixtureA.sessionToken;
    tokenAdminB = fixtureB.sessionToken;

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

    const ibuScope = groupScoped(orgAId, groupAIbu);
    const [ibuAdminRole] = await connection.db
      .select({ id: roles.id })
      .from(roles)
      .where(ibuScope.where(roles, eq(roles.name, "Super Admin")));
    const [ibuAdmin] = await connection.db
      .insert(users)
      .values(
        ibuScope.values(users, {
          roleId: ibuAdminRole!.id,
          name: "Admin Ibu A",
          username: `admin-ibu-a-${randomUUID().slice(0, 8)}`,
          passwordHash: "hash-fiktif",
        }),
      )
      .returning({ id: users.id });
    tokenAdminAIbu = (await insertSession(connection.db, ibuAdmin!.id, orgAId)).token;

    const scope = groupScoped(orgAId, groupABapak);
    const [bendahara] = await connection.db
      .select({ id: roles.id })
      .from(roles)
      .where(scope.where(roles, eq(roles.name, "Bendahara")));
    const [viewer] = await connection.db
      .insert(users)
      .values(
        scope.values(users, {
          roleId: bendahara!.id,
          name: "Tanpa Izin Publikasi",
          username: `tanpa-publikasi-${randomUUID().slice(0, 8)}`,
          passwordHash: "hash-fiktif",
        }),
      )
      .returning({ id: users.id });
    tokenWithoutPublish = (await insertSession(connection.db, viewer!.id, orgAId)).token;
  });

  beforeEach(() => {
    mocks.cookie.value = tokenAdminA;
    mocks.revalidatePath.mockClear();
  });

  afterAll(async () => {
    setDatabaseForTests(undefined);
    await connection.pool.end();
    await dropTemporaryDatabase(testDatabaseUrl as string, databaseName);
  });

  it("menerbitkan ulang salinan aman, mengganti periode, dan menarik per kelompok", async () => {
    const period = data(
      await createPeriod({
        name: "Periode Bapak 2026",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
      }),
    );
    const periodNext = data(
      await createPeriod({
        name: "Periode Bapak 2027",
        startDate: "2027-01-01",
        endDate: "2027-12-31",
      }),
    );
    const scope = groupScoped(orgAId, groupABapak);
    const [resident] = await connection.db
      .insert(residents)
      .values(
        scope.values(residents, {
          name: "Budi Publik",
          age: 42,
          address: "Alamat yang tidak boleh publik",
        }),
      )
      .returning({ id: residents.id });
    const chair = data(
      await createPosition({
        periodId: period.id,
        name: "Ketua",
        parentId: "",
        residentId: resident!.id,
      }),
    );
    data(
      await createPosition({
        periodId: period.id,
        name: "Seksi Khusus",
        parentId: chair.id,
        residentId: "",
        layer: 4,
      }),
    );

    mocks.revalidatePath.mockClear();
    const published = data(await publishStructure({ periodId: period.id }));
    expect(published.periodId).toBe(period.id);
    expect(mocks.revalidatePath.mock.calls).toEqual([
      ["/struktur"],
      ["/"],
    ]);

    const [firstPublication] = await connection.db
      .select({ snapshot: structurePublications.snapshot, periodId: structurePublications.periodId })
      .from(structurePublications)
      .where(scope.where(structurePublications));
    expect(firstPublication!.periodId).toBe(period.id);
    expect(firstPublication!.snapshot).toMatchObject({
      period: { name: "Periode Bapak 2026" },
      positions: [
        { id: "n1", parentId: null, name: "Ketua", layer: 1, holderName: "Budi Publik" },
        { id: "n2", parentId: "n1", name: "Seksi Khusus", layer: 4, holderName: null },
      ],
    });
    const serialized = JSON.stringify(firstPublication!.snapshot);
    expect(serialized).not.toContain(resident!.id);
    expect(serialized).not.toContain("Alamat yang tidak boleh publik");
    expect(serialized).not.toContain("archiveReason");

    data(
      await updatePosition({
        id: chair.id,
        name: "Ketua Diperbarui",
        parentId: "",
        residentId: resident!.id,
      }),
    );
    const [beforeRepublish] = await connection.db
      .select({ snapshot: structurePublications.snapshot })
      .from(structurePublications)
      .where(scope.where(structurePublications));
    expect(JSON.stringify(beforeRepublish!.snapshot)).toContain("Ketua");
    expect(JSON.stringify(beforeRepublish!.snapshot)).not.toContain("Ketua Diperbarui");

    data(await publishStructure({ periodId: period.id }));
    const [afterRepublish] = await connection.db
      .select({ snapshot: structurePublications.snapshot })
      .from(structurePublications)
      .where(scope.where(structurePublications));
    expect(JSON.stringify(afterRepublish!.snapshot)).toContain("Ketua Diperbarui");

    data(await publishStructure({ periodId: periodNext.id }));
    const [replacedPublication] = await connection.db
      .select({ periodId: structurePublications.periodId })
      .from(structurePublications)
      .where(scope.where(structurePublications));
    expect(replacedPublication!.periodId).toBe(periodNext.id);

    data(await unpublishStructure({}));
    const publications = await connection.db
      .select({ id: structurePublications.id })
      .from(structurePublications)
      .where(scope.where(structurePublications));
    expect(publications).toEqual([]);
    const [storedPeriod] = await connection.db
      .select({ id: periods.id })
      .from(periods)
      .where(scope.where(periods, eq(periods.id, periodNext.id)));
    expect(storedPeriod!.id).toBe(periodNext.id);

    const audit = await connection.db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(scoped(orgAId).where(auditLogs, eq(auditLogs.module, "struktur")));
    expect(audit.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        "struktur.publikasi.terbit",
        "struktur.publikasi.tarik",
      ]),
    );
  });

  it("menolak publikasi tanpa izin dan periode dari kelompok atau RT lain", async () => {
    mocks.cookie.value = tokenAdminAIbu;
    const ibuPeriod = data(
      await createPeriod({
        name: "Periode Ibu",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
      }),
    );
    expect(ibuPeriod.id).not.toBe("");

    mocks.cookie.value = tokenWithoutPublish;
    await expect(publishStructure({ periodId: ibuPeriod.id })).resolves.toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });

    mocks.cookie.value = tokenAdminB;
    const foreignPeriod = data(
      await createPeriod({
        name: "Periode RT B",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
      }),
    );
    expect(foreignPeriod.id).not.toBe("");

    mocks.cookie.value = tokenAdminA;
    await expect(publishStructure({ periodId: foreignPeriod.id })).resolves.toMatchObject({
      ok: false,
      code: "NOT_FOUND",
    });

    const ibuRows = await connection.db
      .select({ id: periods.id })
      .from(periods)
      .where(groupScoped(orgAId, groupAIbu).where(periods));
    expect(ibuRows.map((row) => row.id)).toContain(ibuPeriod.id);
    const foreignRows = await connection.db
      .select({ id: periods.id })
      .from(periods)
      .where(groupScoped(orgBId, groupBBapak).where(periods));
    expect(foreignRows.map((row) => row.id)).toContain(foreignPeriod.id);
  });

  it("membatasi aksi dan salinan publik pada kelompok sesi", async () => {
    mocks.cookie.value = tokenAdminAIbu;
    const ibuPeriod = data(
      await createPeriod({
        name: "Periode Ibu Terbit",
        startDate: "2028-01-01",
        endDate: "2028-12-31",
      }),
    );
    data(await publishStructure({ periodId: ibuPeriod.id }));

    mocks.cookie.value = tokenAdminA;
    const bapakPeriod = data(
      await createPeriod({
        name: "Periode Bapak Terbit",
        startDate: "2028-01-01",
        endDate: "2028-12-31",
      }),
    );
    data(await publishStructure({ periodId: bapakPeriod.id }));
    data(await unpublishStructure({}));

    const ibuPublications = await connection.db
      .select({ periodId: structurePublications.periodId })
      .from(structurePublications)
      .where(groupScoped(orgAId, groupAIbu).where(structurePublications));
    const bapakPublications = await connection.db
      .select({ id: structurePublications.id })
      .from(structurePublications)
      .where(groupScoped(orgAId, groupABapak).where(structurePublications));
    expect(ibuPublications).toEqual([{ periodId: ibuPeriod.id }]);
    expect(bapakPublications).toEqual([]);

    const ibuPositions = await connection.db
      .select({ id: positions.id })
      .from(positions)
      .where(
        groupScoped(orgAId, groupAIbu).where(
          positions,
          eq(positions.periodId, ibuPeriod.id),
          isNull(positions.archivedAt),
        ),
      );
    expect(ibuPositions).toEqual([]);
  });
});
