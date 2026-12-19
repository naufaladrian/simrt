import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { setDatabaseForTests, type DatabaseConnection } from "@/db";
import {
  auditLogs,
  groups,
  organizations,
  rolePermissions,
  roles,
  users,
} from "@/db/schema";
import type { ActionResult } from "@/lib/errors";
import type { Permission } from "@/lib/permissions";
import { groupScoped, scoped } from "@/lib/scope";
import { getSession, insertSession } from "@/lib/session";
import { requireTestDatabase } from "@/test/db";
import { createOrganizationFixture } from "@/test/organizations";
import {
  createTemporaryDatabase,
  dropTemporaryDatabase,
} from "@/test/temporary-database";
import {
  publishRules,
  saveOrganizationProfile,
  saveRulesDraft,
  unpublishRules,
} from "./actions";
import { getOrganizationProfile, getPublicOrganizationProfile } from "./queries";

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

const profileInput = {
  orgName: "RT 001 Harmoni",
  rt: "001",
  rw: "002",
  kelurahan: "Kelurahan Melati",
  kecamatan: "Kecamatan Mawar",
  kota: "Kota Anggrek",
  address: "Jalan Melati No. 1\nRT 001/RW 002",
  description: "RT yang rukun, tertib, dan gotong royong.",
};

const initialDraft =
  "1. Warga wajib menjaga kebersihan lingkungan.\n2. Iuran kas dibayar paling lambat tanggal 10.";

describeWithDatabase("pengaturan profil RT dan tata tertib", () => {
  let connection: DatabaseConnection;
  let databaseName = "";

  let orgAId = "";
  let groupABapak = "";
  let groupAIbu = "";
  let adminAUserId = "";
  let tokenAdminBapakA = "";
  let tokenAdminIbuA = "";
  let tokenViewer = "";
  let tokenEditor = "";
  let originalSlugA = "";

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
    const roleName = `Peran ${randomUUID().slice(0, 8)}`;
    const [role] = await connection.db
      .insert(roles)
      .values(
        scope.values(roles, { name: roleName, isDefaultAdmin: false }),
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
          name: "Pengurus Uji Izin",
          username: `izin-${randomUUID().slice(0, 12)}`,
          passwordHash: "hash-fiktif",
        }),
      )
      .returning({ id: users.id });
    const session = await insertSession(connection.db, user.id, orgId);
    return { token: session.token, userId: user.id };
  }

  beforeAll(async () => {
    const temporary = await createTemporaryDatabase(
      testDatabaseUrl as string,
      "simrt_pengaturan",
    );
    connection = temporary.connection;
    databaseName = temporary.databaseName;
    setDatabaseForTests(connection);

    const first = await createOrganizationFixture(connection.db, {
      orgName: "RT Pengaturan Pertama",
      slug: `rt-pengaturan-${randomUUID().slice(0, 8)}`,
      rt: "001",
      rw: "002",
      admin: {
        name: "Admin Bapak A",
        username: `admin-bapak-${randomUUID().slice(0, 8)}`,
      },
    });
    orgAId = first.orgId;
    adminAUserId = first.adminUserId;
    tokenAdminBapakA = first.sessionToken;
    originalSlugA = first.slug;

    const groupsA = await connection.db
      .select({ id: groups.id, type: groups.type })
      .from(groups)
      .where(scoped(orgAId).where(groups));

    groupABapak = groupsA.find((group) => group.type === "bapak")!.id;
    groupAIbu = groupsA.find((group) => group.type === "ibu")!.id;

    tokenAdminIbuA = (
      await createAccount(orgAId, groupAIbu, "Super Admin")
    ).token;
    tokenViewer = (
      await createRoleAccount(orgAId, groupABapak, [
        { module: "pengaturan", action: "lihat" },
      ])
    ).token;
    tokenEditor = (
      await createRoleAccount(orgAId, groupABapak, [
        { module: "pengaturan", action: "lihat" },
        { module: "pengaturan", action: "ubah" },
      ])
    ).token;
  });

  beforeEach(() => {
    mocks.cookie.value = tokenAdminBapakA;
    mocks.revalidatePath.mockClear();
  });

  afterAll(async () => {
    if (!connection) return;
    setDatabaseForTests(undefined);
    await connection.pool.end();
    await dropTemporaryDatabase(testDatabaseUrl as string, databaseName);
  });

  it("menyimpan profil dari Super Admin Bapak-bapak dan dapat dibaca Super Admin Ibu-ibu", async () => {
    const result = readResult(
      await saveOrganizationProfile({
        ...profileInput,
        // Cakupan dari klien harus diabaikan.
        orgId: "00000000-0000-0000-0000-000000000000",
      }),
    );

    expect(result).toMatchObject({
      id: orgAId,
      name: profileInput.orgName,
      rt: profileInput.rt,
      rw: profileInput.rw,
    });
    expect(mocks.revalidatePath.mock.calls).toEqual([
      ["/pengaturan"],
      ["/"],
    ]);

    const [stored] = await connection.db
      .select()
      .from(organizations)
      .where(eq(organizations.id, orgAId));
    expect(stored).toMatchObject({
      id: orgAId,
      slug: originalSlugA,
      name: profileInput.orgName,
      rt: profileInput.rt,
      rw: profileInput.rw,
      kelurahanDesa: profileInput.kelurahan,
      kecamatan: profileInput.kecamatan,
      kotaKabupaten: profileInput.kota,
      address: profileInput.address,
      description: profileInput.description,
    });

    // Super Admin kelompok Ibu-ibu melihat profil yang sama di RT yang sama.
    mocks.cookie.value = tokenAdminIbuA;
    const sessionIbu = await getSession();
    expect(sessionIbu).not.toBeNull();
    await expect(getOrganizationProfile(sessionIbu!)).resolves.toMatchObject({
      id: orgAId,
      name: profileInput.orgName,
      rt: profileInput.rt,
      rw: profileInput.rw,
      kelurahanDesa: profileInput.kelurahan,
      kecamatan: profileInput.kecamatan,
      kotaKabupaten: profileInput.kota,
      address: profileInput.address,
      description: profileInput.description,
    });

    // Super Admin Ibu-ibu juga dapat menyimpan perubahan profil RT yang sama.
    const updatedDescription = "RT yang aktif dan peduli lingkungan.";
    expect(
      readResult(
        await saveOrganizationProfile({
          ...profileInput,
          description: updatedDescription,
        }),
      ),
    ).toMatchObject({ id: orgAId });

    mocks.cookie.value = tokenAdminBapakA;
    const sessionBapak = await getSession();
    await expect(
      getOrganizationProfile(sessionBapak!),
    ).resolves.toMatchObject({ description: updatedDescription });
  });

  it("menolak input profil tidak valid, HTML mentah, dan akun tanpa izin", async () => {
    const invalid = await saveOrganizationProfile({
      ...profileInput,
      orgName: "   ",
      description: "<b>teks tebal</b>",
      address: "a".repeat(301),
    });
    expect(invalid).toMatchObject({
      ok: false,
      code: "VALIDATION",
      fieldErrors: {
        orgName: [expect.stringMatching(/wajib diisi/i)],
        description: ["Teks tidak boleh berisi HTML."],
        address: [expect.stringMatching(/maksimal/i)],
      },
    });

    const [before] = await connection.db
      .select({ name: organizations.name, description: organizations.description })
      .from(organizations)
      .where(eq(organizations.id, orgAId));

    mocks.cookie.value = tokenViewer;
    await expect(
      saveOrganizationProfile(profileInput),
    ).resolves.toMatchObject({ ok: false, code: "FORBIDDEN" });
    await expect(saveRulesDraft({ draft: initialDraft })).resolves.toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
    await expect(publishRules({})).resolves.toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });

    const [afterViewer] = await connection.db
      .select({ name: organizations.name, description: organizations.description })
      .from(organizations)
      .where(eq(organizations.id, orgAId));
    expect(afterViewer).toEqual(before);

    // Peran dengan izin ubah boleh menyimpan, tetapi tidak boleh publikasi.
    mocks.cookie.value = tokenEditor;
    await expect(saveOrganizationProfile(profileInput)).resolves.toMatchObject({
      ok: true,
    });
    await expect(saveRulesDraft({ draft: initialDraft })).resolves.toMatchObject({
      ok: true,
    });
    await expect(publishRules({})).resolves.toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
    await expect(unpublishRules({})).resolves.toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
  });

  it("menjalankan siklus draf, publikasi, ubah draf, publikasi ulang, dan tarik publikasi", async () => {
    mocks.cookie.value = tokenAdminBapakA;
    mocks.revalidatePath.mockClear();

    const saved = readResult(await saveRulesDraft({ draft: initialDraft }));
    expect(saved).toEqual({
      id: orgAId,
      draft: initialDraft,
      draftLength: initialDraft.length,
    });
    expect(mocks.revalidatePath.mock.calls).toEqual([
      ["/pengaturan"],
      ["/"],
    ]);

    // Draf belum boleh tampil di publik sebelum dipublikasikan.
    await expect(getPublicOrganizationProfile()).resolves.toMatchObject({
      status: "ready",
      organization: {
        rules: null,
        rulesPublishedAt: null,
      },
    });

    // Validasi: publikasi kosong/spasi ditolak.
    readResult(await saveRulesDraft({ draft: "   \n   " }));
    await expect(publishRules({})).resolves.toMatchObject({
      ok: false,
      code: "RULES_EMPTY",
    });
    await expect(unpublishRules({})).resolves.toMatchObject({
      ok: false,
      code: "NOT_PUBLISHED",
    });

    // Validasi: HTML mentah dan panjang berlebih ditolak.
    const htmlDraft = await saveRulesDraft({
      draft: "<script>alert('x')</script>",
    });
    expect(htmlDraft).toMatchObject({
      ok: false,
      code: "VALIDATION",
      fieldErrors: { draft: ["Teks tidak boleh berisi HTML."] },
    });
    const longDraft = await saveRulesDraft({ draft: "a".repeat(10_001) });
    expect(longDraft).toMatchObject({
      ok: false,
      code: "VALIDATION",
      fieldErrors: { draft: [expect.stringMatching(/maksimal/i)] },
    });

    // Simpan draf válid lalu publikasikan (oleh Super Admin Ibu-ibu).
    mocks.cookie.value = tokenAdminIbuA;
    readResult(await saveRulesDraft({ draft: initialDraft }));
    const published = readResult(await publishRules({}));
    expect(published).toMatchObject({
      id: orgAId,
      published: initialDraft,
    });
    expect(Number.isNaN(new Date(published.publishedAt).getTime())).toBe(false);

    const publicAfterPublish = await getPublicOrganizationProfile();
    expect(publicAfterPublish).toMatchObject({
      status: "ready",
      organization: {
        rules: initialDraft,
        rulesPublishedAt: expect.any(Date),
        name: profileInput.orgName,
        address: profileInput.address,
        description: profileInput.description,
      },
    });

    // Mengubah draf tidak mengubah salinan publik.
    const newerDraft = "1. Warga wajib ikut kerja bakti bulanan.";
    mocks.cookie.value = tokenEditor;
    readResult(await saveRulesDraft({ draft: newerDraft }));

    const publicWhileDraftChanged = await getPublicOrganizationProfile();
    expect(publicWhileDraftChanged).toMatchObject({
      status: "ready",
      organization: { rules: initialDraft },
    });

    // Publikasikan ulang menyalin draf tersimpan yang baru.
    mocks.cookie.value = tokenAdminBapakA;
    const republished = readResult(await publishRules({}));
    expect(republished).toMatchObject({
      id: orgAId,
      published: newerDraft,
    });
    await expect(getPublicOrganizationProfile()).resolves.toMatchObject({
      status: "ready",
      organization: { rules: newerDraft },
    });

    // Tarik publikasi menghapus dari publik, tetapi draf tetap tersimpan.
    expect(readResult(await unpublishRules({}))).toEqual({ id: orgAId });
    const publicAfterUnpublish = await getPublicOrganizationProfile();
    expect(publicAfterUnpublish).toMatchObject({
      status: "ready",
      organization: { rules: null, rulesPublishedAt: null },
    });

    const [stored] = await connection.db
      .select({
        rulesDraft: organizations.rulesDraft,
        rulesPublished: organizations.rulesPublished,
        rulesPublishedAt: organizations.rulesPublishedAt,
      })
      .from(organizations)
      .where(eq(organizations.id, orgAId));
    expect(stored).toEqual({
      rulesDraft: newerDraft,
      rulesPublished: null,
      rulesPublishedAt: null,
    });

    // Audit tersimpan untuk setiap aksi tanpa memuat isi lengkap tata tertib.
    const logs = await connection.db
      .select({
        userId: auditLogs.userId,
        action: auditLogs.action,
        metadata: auditLogs.metadata,
      })
      .from(auditLogs)
      .where(scoped(orgAId).where(auditLogs));

    const actions = logs.map((log) => log.action);
    expect(actions).toContain("pengaturan.profil.simpan");
    expect(actions).toContain("pengaturan.tata_tertib.simpan_draf");
    expect(actions).toContain("pengaturan.tata_tertib.publikasi");
    expect(actions).toContain("pengaturan.tata_tertib.tarik_publikasi");

    const rulesLogs = logs.filter((log) =>
      log.action.startsWith("pengaturan.tata_tertib."),
    );
    expect(rulesLogs.length).toBeGreaterThan(0);
    for (const log of rulesLogs) {
      expect(log.userId).toEqual(expect.any(String));
      const serialized = JSON.stringify(log.metadata);
      expect(serialized).not.toContain(initialDraft);
      expect(serialized).not.toContain(newerDraft);
    }
  });

  it("mengisolasi data antar-organisasi meski klien mengirim orgId lain", async () => {
    const second = await createOrganizationFixture(connection.db, {
      orgName: "RT Pengaturan Kedua",
      slug: `rt-pengaturan-${randomUUID().slice(0, 8)}`,
      rt: "021",
      rw: "022",
      admin: {
        name: "Admin Org B",
        username: `admin-b-${randomUUID().slice(0, 8)}`,
      },
    });
    const orgBId = second.orgId;
    const tokenAdminB = second.sessionToken;

    const [beforeA] = await connection.db
      .select({
        name: organizations.name,
        rulesDraft: organizations.rulesDraft,
      })
      .from(organizations)
      .where(eq(organizations.id, orgAId));

    mocks.cookie.value = tokenAdminB;
    const result = readResult(
      await saveOrganizationProfile({
        ...profileInput,
        orgName: "RT Organisasi B",
        orgId: orgAId,
      }),
    );
    expect(result.id).toBe(orgBId);

    const [afterA] = await connection.db
      .select({
        name: organizations.name,
        rulesDraft: organizations.rulesDraft,
      })
      .from(organizations)
      .where(eq(organizations.id, orgAId));
    expect(afterA).toEqual(beforeA);

    const [orgB] = await connection.db
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, orgBId));
    expect(orgB.name).toBe("RT Organisasi B");

    // Admin organisasi B hanya dapat mengubah data organisasi B.
    mocks.cookie.value = tokenAdminB;
    readResult(await saveRulesDraft({ draft: "Tata tertib organisasi B" }));
    const [draftA] = await connection.db
      .select({ rulesDraft: organizations.rulesDraft })
      .from(organizations)
      .where(eq(organizations.id, orgAId));
    expect(draftA.rulesDraft).toBe(beforeA.rulesDraft);

    // Dengan dua organisasi terdaftar, halaman publik tidak memilih salah satu.
    await expect(getPublicOrganizationProfile()).resolves.toEqual({
      status: "ambiguous",
    });

    // Pastikan audit mencatat pelaku dari sesi (Super Admin Bapak-bapak).
    const profileLogs = await connection.db
      .select({ userId: auditLogs.userId })
      .from(auditLogs)
      .where(
        scoped(orgAId).where(
          auditLogs,
          eq(auditLogs.action, "pengaturan.profil.simpan"),
        ),
      );
    expect(
      profileLogs.some((log) => log.userId === adminAUserId),
    ).toBe(true);
  });
});
