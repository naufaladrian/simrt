import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { setDatabaseForTests, type DatabaseConnection } from "@/db";
import {
  activities,
  auditLogs,
  groups,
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
  archiveActivity,
  createActivity,
  publishActivity,
  unpublishActivity,
  updateActivity,
} from "./actions";
import { getActivity, listActivities } from "./queries";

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
  title: "Kerja Bakti Lingkungan",
  description: "Membersihkan saluran air bersama warga.",
  location: "Gang 1 sampai Gang 3",
  startsAt: "2026-12-20T08:00:00+07:00",
  endsAt: "2026-12-20T10:30:00+07:00",
};

function readResult<T>(result: ActionResult<T>): T {
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

describeWithDatabase("aksi dan pembacaan Kegiatan", () => {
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
  let tokenEditorNoPublish = "";
  let adminAUserId = "";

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
    const [user] = await connection.db
      .insert(users)
      .values(
        scope.values(users, {
          roleId: role.id,
          name: `Pengurus ${roleName}`,
          username: `uji-${randomUUID().slice(0, 12)}`,
          passwordHash: "hash-fiktif",
        }),
      )
      .returning({ id: users.id });
    const session = await insertSession(connection.db, user.id, orgId);
    return { token: session.token, userId: user.id };
  }

  async function createRoleAccount(
    orgId: string,
    groupId: string,
    permissions: Permission[],
  ) {
    const scope = groupScoped(orgId, groupId);
    const roleName = `Editor ${randomUUID().slice(0, 8)}`;
    const [role] = await connection.db
      .insert(roles)
      .values(
        scope.values(roles, {
          name: roleName,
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
          name: "Editor Kegiatan",
          username: `editor-${randomUUID().slice(0, 12)}`,
          passwordHash: "hash-fiktif",
        }),
      )
      .returning({ id: users.id });
    const session = await insertSession(connection.db, user.id, orgId);
    return session.token;
  }

  beforeAll(async () => {
    const temporary = await createTemporaryDatabase(
      testDatabaseUrl as string,
      "simrt_kegiatan",
    );
    connection = temporary.connection;
    databaseName = temporary.databaseName;
    setDatabaseForTests(connection);

    const first = await createOrganizationFixture(connection.db, {
      orgName: "RT Kegiatan Pertama",
      slug: `rt-kegiatan-${randomUUID().slice(0, 8)}`,
      rt: "011",
      rw: "012",
      admin: {
        name: "Admin Kegiatan A",
        username: `admin-kegiatan-${randomUUID().slice(0, 8)}`,
      },
    });
    const second = await createOrganizationFixture(connection.db, {
      orgName: "RT Kegiatan Kedua",
      slug: `rt-kegiatan-${randomUUID().slice(0, 8)}`,
      rt: "021",
      rw: "022",
      admin: {
        name: "Admin Kegiatan B",
        username: `admin-kegiatan-${randomUUID().slice(0, 8)}`,
      },
    });

    orgAId = first.orgId;
    orgBId = second.orgId;
    adminAUserId = first.adminUserId;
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

    tokenIbuA = (await createAccount(orgAId, groupAIbu, "Seksi Kegiatan")).token;
    tokenViewer = (await createAccount(orgAId, groupABapak, "Bendahara")).token;
    tokenEditorNoPublish = await createRoleAccount(orgAId, groupABapak, [
      { module: "kegiatan", action: "lihat" },
      { module: "kegiatan", action: "tambah" },
      { module: "kegiatan", action: "ubah" },
      { module: "kegiatan", action: "arsip" },
    ]);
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

  it("menjalankan siklus draf, ubah, publikasi, batal publikasi, arsip, validasi jadwal, dan audit", async () => {
    const invalidSchedule = await createActivity({
      ...baseFields,
      endsAt: "2026-12-20T07:00:00+07:00",
    });
    expect(invalidSchedule).toMatchObject({
      ok: false,
      code: "VALIDATION",
      fieldErrors: { endsAt: ["Waktu selesai tidak boleh sebelum waktu mulai."] },
    });

    const created = readResult(
      await createActivity({
        ...baseFields,
        // Cakupan dari klien harus diabaikan.
        orgId: orgBId,
        groupId: groupBBapak,
      }),
    );
    expect(created.id).toEqual(expect.any(String));
    expect(mocks.revalidatePath.mock.calls).toEqual([["/kegiatan"], ["/beranda"], ["/"]]);

    const [stored] = await connection.db
      .select({
        orgId: activities.orgId,
        groupId: activities.groupId,
        createdBy: activities.createdBy,
        publishedAt: activities.publishedAt,
        archivedAt: activities.archivedAt,
      })
      .from(activities)
      .where(eq(activities.id, created.id));
    expect(stored).toEqual({
      orgId: orgAId,
      groupId: groupABapak,
      createdBy: adminAUserId,
      publishedAt: null,
      archivedAt: null,
    });

    await expect(getActivity({ id: created.id })).resolves.toMatchObject({
      ok: true,
      data: {
        ...baseFields,
        startsAt: new Date(baseFields.startsAt),
        endsAt: new Date(baseFields.endsAt),
        publishedAt: null,
        archivedAt: null,
        archiveReason: null,
      },
    });
    expect(
      readResult(await listActivities({ status: "draft" })).rows.map(
        (row) => row.id,
      ),
    ).toContain(created.id);

    const updatedTitle = "Kerja Bakti Saluran Air";
    expect(
      readResult(
        await updateActivity({
          id: created.id,
          ...baseFields,
          title: updatedTitle,
          location: "Sepanjang Gang 2",
        }),
      ),
    ).toEqual({ id: created.id });
    await expect(getActivity({ id: created.id })).resolves.toMatchObject({
      ok: true,
      data: {
        title: updatedTitle,
        location: "Sepanjang Gang 2",
        publishedAt: null,
      },
    });

    expect(readResult(await publishActivity({ id: created.id }))).toEqual({
      id: created.id,
    });
    const published = readResult(await getActivity({ id: created.id }));
    expect(published?.publishedAt).toBeInstanceOf(Date);
    expect(
      readResult(await listActivities({ status: "published" })).rows.map(
        (row) => row.id,
      ),
    ).toContain(created.id);
    expect(
      readResult(await listActivities({ status: "draft" })).rows.map(
        (row) => row.id,
      ),
    ).not.toContain(created.id);
    await expect(publishActivity({ id: created.id })).resolves.toMatchObject({
      ok: false,
      code: "NOT_FOUND",
    });

    expect(readResult(await unpublishActivity({ id: created.id }))).toEqual({
      id: created.id,
    });
    expect(
      readResult(await getActivity({ id: created.id }))?.publishedAt,
    ).toBeNull();
    expect(
      readResult(await listActivities({ status: "draft" })).rows.map(
        (row) => row.id,
      ),
    ).toContain(created.id);

    readResult(await publishActivity({ id: created.id }));
    await expect(
      archiveActivity({ id: created.id, reason: " " }),
    ).resolves.toMatchObject({
      ok: false,
      code: "VALIDATION",
      fieldErrors: { reason: ["Alasan arsip wajib diisi."] },
    });
    const archiveReason = "Kegiatan sudah selesai dilaksanakan.";
    expect(
      readResult(await archiveActivity({ id: created.id, reason: archiveReason })),
    ).toEqual({ id: created.id });

    await expect(getActivity({ id: created.id })).resolves.toMatchObject({
      ok: true,
      data: {
        archivedAt: expect.any(Date),
        archiveReason,
      },
    });
    expect(
      readResult(await listActivities({ status: "archived", search: "saluran" }))
        .rows.map((row) => row.id),
    ).toContain(created.id);
    expect(
      readResult(await listActivities({ status: "published" })).rows.map(
        (row) => row.id,
      ),
    ).not.toContain(created.id);

    await expect(
      updateActivity({ id: created.id, ...baseFields }),
    ).resolves.toMatchObject({ ok: false, code: "NOT_FOUND" });
    await expect(publishActivity({ id: created.id })).resolves.toMatchObject({
      ok: false,
      code: "NOT_FOUND",
    });
    await expect(unpublishActivity({ id: created.id })).resolves.toMatchObject({
      ok: false,
      code: "NOT_FOUND",
    });
    await expect(
      archiveActivity({ id: created.id, reason: archiveReason }),
    ).resolves.toMatchObject({ ok: false, code: "NOT_FOUND" });

    const audit = await connection.db
      .select()
      .from(auditLogs)
      .where(
        scoped(orgAId).where(auditLogs, eq(auditLogs.entityId, created.id)),
      );
    expect(audit.map((row) => row.action).sort()).toEqual(
      [
        "kegiatan.arsip",
        "kegiatan.batal_publikasi",
        "kegiatan.publikasi",
        "kegiatan.publikasi",
        "kegiatan.tambah",
        "kegiatan.ubah",
      ].sort(),
    );
    expect(audit).toEqual(
      Array.from({ length: 6 }, () =>
        expect.objectContaining({
          entityType: "kegiatan",
          module: "kegiatan",
          metadata: {},
          userId: adminAUserId,
        }),
      ),
    );
    expect(
      mocks.revalidatePath.mock.calls.filter(([path]) => path === "/kegiatan")
        .length,
    ).toBe(6);
    expect(
      mocks.revalidatePath.mock.calls.filter(([path]) => path === "/").length,
    ).toBe(6);
  });

  it("mengisolasi daftar, pencarian, detail, dan semua aksi untuk dua kelompok dan dua RT", async () => {
    const entries: { token: string; id: string; title: string }[] = [];
    const tokens = [
      { token: tokenAdminA, title: "Kegiatan Bapak A" },
      { token: tokenIbuA, title: "Kegiatan Ibu A" },
      { token: tokenOtherOrg, title: "Kegiatan RT B" },
    ];

    for (const [index, entry] of tokens.entries()) {
      mocks.cookie.value = entry.token;
      const title = `Isolasi ${entry.title} ${index}`;
      const created = readResult(
        await createActivity({
          ...baseFields,
          title,
          description: `Deskripsi isolasi ${index}`,
          startsAt: `2026-12-2${index + 1}T08:00:00+07:00`,
          endsAt: `2026-12-2${index + 1}T09:00:00+07:00`,
          orgId: orgBId,
          groupId: groupABapak,
        }),
      );
      entries.push({ token: entry.token, id: created.id, title });
    }

    mocks.revalidatePath.mockClear();
    const absentId = randomUUID();

    for (const own of entries) {
      mocks.cookie.value = own.token;
      const activeIds = readResult(await listActivities({})).rows.map(
        (row) => row.id,
      );
      expect(activeIds).toContain(own.id);
      expect(
        readResult(await listActivities({ search: "isolasi" })).rows.map(
          (row) => row.id,
        ),
      ).toEqual([own.id]);
      expect(readResult(await getActivity({ id: own.id }))?.id).toBe(own.id);

      for (const other of entries.filter((entry) => entry.token !== own.token)) {
        expect(activeIds).not.toContain(other.id);
        for (const id of [other.id, absentId]) {
          await expect(getActivity({ id })).resolves.toEqual({
            ok: true,
            data: null,
          });
          await expect(
            updateActivity({ id, ...baseFields, title: "Percobaan Lintas" }),
          ).resolves.toMatchObject({ ok: false, code: "NOT_FOUND" });
          await expect(publishActivity({ id })).resolves.toMatchObject({
            ok: false,
            code: "NOT_FOUND",
          });
          await expect(unpublishActivity({ id })).resolves.toMatchObject({
            ok: false,
            code: "NOT_FOUND",
          });
          await expect(
            archiveActivity({ id, reason: "Percobaan lintas kelompok." }),
          ).resolves.toMatchObject({ ok: false, code: "NOT_FOUND" });
        }
      }
    }

    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("membatasi pengguna lihat-saja dan pengguna ubah tanpa izin publikasi", async () => {
    const created = readResult(
      await createActivity({
        ...baseFields,
        title: "Kegiatan Izin Uji",
      }),
    );
    mocks.revalidatePath.mockClear();

    mocks.cookie.value = tokenViewer;
    await expect(listActivities({ search: "Izin Uji" })).resolves.toMatchObject({
      ok: true,
      data: { rows: [{ id: created.id }] },
    });
    await expect(getActivity({ id: created.id })).resolves.toMatchObject({
      ok: true,
      data: { id: created.id },
    });
    for (const result of await Promise.all([
      createActivity(baseFields),
      updateActivity({ id: created.id, ...baseFields }),
      publishActivity({ id: created.id }),
      unpublishActivity({ id: created.id }),
      archiveActivity({ id: created.id, reason: "Tidak boleh." }),
    ])) {
      expect(result).toMatchObject({ ok: false, code: "FORBIDDEN" });
    }
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    mocks.cookie.value = tokenEditorNoPublish;
    const editorDraft = readResult(
      await createActivity({
        ...baseFields,
        title: "Draf Editor",
      }),
    );
    expect(
      readResult(
        await updateActivity({
          id: editorDraft.id,
          ...baseFields,
          title: "Draf Editor Diperbarui",
        }),
      ),
    ).toEqual({ id: editorDraft.id });
    await expect(publishActivity({ id: editorDraft.id })).resolves.toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
    await expect(
      unpublishActivity({ id: editorDraft.id }),
    ).resolves.toMatchObject({ ok: false, code: "FORBIDDEN" });

    mocks.cookie.value = tokenAdminA;
    readResult(await publishActivity({ id: editorDraft.id }));
    expect(
      readResult(
        await updateActivity({
          id: editorDraft.id,
          ...baseFields,
          title: "Terbit Diperbarui Admin",
        }),
      ),
    ).toEqual({ id: editorDraft.id });

    mocks.cookie.value = tokenEditorNoPublish;
    await expect(
      updateActivity({
        id: editorDraft.id,
        ...baseFields,
        title: "Ubah Saat Terbit",
      }),
    ).resolves.toMatchObject({ ok: false, code: "PUBLISHED_LOCKED" });
    await expect(
      getActivity({ id: editorDraft.id }),
    ).resolves.toMatchObject({
      ok: true,
      data: { title: "Terbit Diperbarui Admin" },
    });
    await expect(
      unpublishActivity({ id: editorDraft.id }),
    ).resolves.toMatchObject({ ok: false, code: "FORBIDDEN" });

    mocks.cookie.value = tokenAdminA;
    expect(readResult(await unpublishActivity({ id: editorDraft.id }))).toEqual({
      id: editorDraft.id,
    });

    mocks.cookie.value = tokenEditorNoPublish;
    expect(
      readResult(
        await updateActivity({
          id: editorDraft.id,
          ...baseFields,
          title: "Draf Editor Setelah Batal Terbit",
        }),
      ),
    ).toEqual({ id: editorDraft.id });
  });

  it("database menolak urutan jadwal terbalik dan pasangan RT dengan kelompok milik RT lain", async () => {
    const base = {
      title: "Kegiatan Kendala Uji",
      description: "Deskripsi uji kendala database.",
      location: "Balai Warga",
      startsAt: new Date("2026-12-20T08:00:00+07:00"),
      endsAt: new Date("2026-12-20T07:00:00+07:00"),
      createdBy: adminAUserId,
      orgId: orgAId,
      groupId: groupABapak,
    };

    await expect(connection.db.insert(activities).values(base)).rejects.toMatchObject({
      cause: { constraint: "activities_schedule_order_check" },
    });

    await expect(
      connection.db.insert(activities).values({
        ...base,
        endsAt: new Date("2026-12-20T10:00:00+07:00"),
        orgId: orgBId,
      }),
    ).rejects.toMatchObject({
      cause: { constraint: "activities_org_id_group_id_fk" },
    });
  });
});
