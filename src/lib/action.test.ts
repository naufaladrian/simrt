import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { setDatabaseForTests } from "@/db";
import {
  createDatabase,
  type Database,
  type DatabaseConnection,
} from "@/db/client";
import { requireTestDatabase } from "@/test/db";
import { auditLogs, groups, organizations, roles, users } from "@/modules/auth/schema";
import { secureAction } from "./action";
import type { PermissionAction, Permissions } from "./permissions";
import type { Session } from "./session";

const mocks = vi.hoisted(() => ({
  getFreshSession: vi.fn(),
  getSession: vi.fn(),
  getSessionPermissions: vi.fn(),
  loadPermissions: vi.fn(),
}));

vi.mock("./session", () => ({
  getFreshSession: mocks.getFreshSession,
  getSession: mocks.getSession,
}));
vi.mock("./permissions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./permissions")>();
  return {
    ...actual,
    getSessionPermissions: mocks.getSessionPermissions,
    loadPermissions: mocks.loadPermissions,
  };
});

const testDatabaseUrl = requireTestDatabase();
const itWithDatabase = testDatabaseUrl ? it : it.skip;
const PLACEHOLDER_DATABASE_URL =
  "postgresql://placeholder:placeholder@127.0.0.1:5432/placeholder";

let connection: DatabaseConnection;
let db: Database;

beforeAll(() => {
  connection = createDatabase(testDatabaseUrl ?? PLACEHOLDER_DATABASE_URL);
  setDatabaseForTests(connection);
  db = connection.db;
});

const baseSession: Session = {
  sessionId: "sesi-uji",
  user: {
    id: "user-uji",
    orgId: "org-uji",
    groupId: "group-uji",
    roleId: "role-uji",
    username: "uji",
    name: "Pengguna Uji",
    mustChangePassword: false,
  },
};

const allowedPermissions: Permissions = {
  isDefaultAdmin: false,
  modules: { warga: new Set<PermissionAction>(["tambah", "lihat"]) },
};

const deniedPermissions: Permissions = {
  isDefaultAdmin: false,
  modules: { warga: new Set<PermissionAction>(["lihat"]) },
};

const schema = z.object({
  name: z.string().min(1, "Nama wajib diisi."),
});

beforeEach(() => {
  mocks.getFreshSession.mockReset().mockResolvedValue(baseSession);
  mocks.getSession.mockReset().mockResolvedValue(baseSession);
  mocks.getSessionPermissions.mockReset().mockResolvedValue(allowedPermissions);
  mocks.loadPermissions.mockReset().mockResolvedValue(allowedPermissions);
});

afterAll(async () => {
  setDatabaseForTests(undefined);
  await connection.pool.end();
});

describe("secureAction", () => {
  it("menolak penulisan ketika pembacaan sesi terbaru tidak menemukan sesi", async () => {
    mocks.getFreshSession.mockResolvedValue(null);

    const action = secureAction({
      kind: "write",
      module: "warga",
      action: "tambah",
      schema,
      audit: {
        action: "warga.tambah",
        entityType: "warga",
        entityId: () => "id-uji",
      },
      handler: async () => ({ saved: true }),
    });

    await expect(action({ name: "A" })).resolves.toEqual({
      ok: false,
      error: "Sesi berakhir. Silakan masuk kembali.",
      code: "UNAUTHENTICATED",
    });
    expect(mocks.getSession).not.toHaveBeenCalled();
  });

  it("mewajibkan ganti kata sandi kecuali diizinkan", async () => {
    const session = {
      ...baseSession,
      user: { ...baseSession.user, mustChangePassword: true },
    };
    mocks.getFreshSession.mockResolvedValue(session);
    mocks.getSession.mockResolvedValue(session);

    const blockedHandler = vi.fn(async () => ({ saved: true }));
    const blockedAction = secureAction({
      kind: "write",
      module: "warga",
      action: "tambah",
      schema,
      audit: {
        action: "warga.tambah",
        entityType: "warga",
        entityId: () => "id-uji",
      },
      handler: blockedHandler,
    });

    await expect(blockedAction({ name: "A" })).resolves.toMatchObject({
      ok: false,
      code: "MUST_CHANGE_PASSWORD",
    });
    expect(blockedHandler).not.toHaveBeenCalled();

    const allowedAction = secureAction({
      kind: "read",
      module: "warga",
      action: "lihat",
      schema,
      allowMustChangePassword: true,
      handler: async () => ({ saved: true }),
    });

    await expect(allowedAction({ name: "A" })).resolves.toEqual({
      ok: true,
      data: { saved: true },
    });
  });

  it("mengembalikan fieldErrors saat validasi gagal", async () => {
    const handler = vi.fn(async () => ({ saved: true }));
    const action = secureAction({
      kind: "write",
      module: "warga",
      action: "tambah",
      schema,
      audit: {
        action: "warga.tambah",
        entityType: "warga",
        entityId: () => "id-uji",
      },
      handler,
    });

    const result = await action({ name: "" });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("VALIDATION");
      expect(result.fieldErrors?.name).toEqual(["Nama wajib diisi."]);
    }
    expect(handler).not.toHaveBeenCalled();
    expect(mocks.loadPermissions).not.toHaveBeenCalled();
  });

  it("menolak penulisan ketika izin terbaru tidak mengizinkannya", async () => {
    mocks.loadPermissions.mockResolvedValue(deniedPermissions);

    const handler = vi.fn(async () => ({ saved: true }));
    const action = secureAction({
      kind: "write",
      module: "warga",
      action: "tambah",
      schema,
      audit: {
        action: "warga.tambah",
        entityType: "warga",
        entityId: () => "id-uji",
      },
      handler,
    });

    await expect(action({ name: "A" })).resolves.toMatchObject({
      ok: false,
      error: "Anda tidak memiliki izin untuk tindakan ini.",
      code: "FORBIDDEN",
    });
    expect(handler).not.toHaveBeenCalled();
    expect(mocks.loadPermissions).toHaveBeenCalledWith("org-uji", "group-uji", "role-uji");
    expect(mocks.getSessionPermissions).not.toHaveBeenCalled();
  });

  it("menjalankan handler dengan orgId dari sesi saat berhasil", async () => {
    const handler = vi.fn(
      async ({
        session,
        orgId,
        input,
      }: {
        session: Session;
        orgId: string;
        input: { name: string };
      }) => ({ orgId, name: input.name, sameSession: session === baseSession }),
    );

    const action = secureAction({
      kind: "read",
      module: "warga",
      action: "lihat",
      schema,
      handler,
    });

    await expect(action({ name: "A" })).resolves.toEqual({
      ok: true,
      data: { orgId: "org-uji", name: "A", sameSession: true },
    });
    expect(handler).toHaveBeenCalledOnce();
    expect(mocks.getSessionPermissions).toHaveBeenCalledWith(baseSession);
    expect(mocks.getFreshSession).not.toHaveBeenCalled();
    expect(mocks.loadPermissions).not.toHaveBeenCalled();
  });

  it("menyembunyikan pesan error tak terduga", async () => {
    const secret = "rahasia-internal-pengguna";
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const action = secureAction({
      kind: "write",
      module: "warga",
      action: "tambah",
      schema,
      audit: {
        action: "warga.tambah",
        entityType: "warga",
        entityId: () => "id-uji",
      },
      handler: async () => {
        throw new Error(secret);
      },
    });

    const result = await action({ name: "A" });
    const logged = errorSpy.mock.calls.flat().join(" ");
    errorSpy.mockRestore();

    expect(result).toEqual({
      ok: false,
      error: "Terjadi kesalahan. Coba lagi.",
      code: "INTERNAL",
    });
    expect(JSON.stringify(result)).not.toContain(secret);
    expect(logged).not.toContain(secret);
  });
});

itWithDatabase(
  "membatalkan perubahan dan audit saat handler melempar error",
  async () => {
    const suffix = randomUUID();
    const [org] = await db
      .insert(organizations)
      .values({
        name: "RT Uji Action",
        slug: `uji-action-${suffix}`,
        rt: "001",
        rw: "001",
      })
      .returning({ id: organizations.id });
    const [group] = await db.insert(groups)
      .values({ orgId: org.id, type: "bapak", name: "Bapak-bapak" })
      .returning({ id: groups.id });
    const [role] = await db
      .insert(roles)
      .values({ orgId: org.id, groupId: group.id, name: `Peran Uji ${suffix}` })
      .returning({ id: roles.id });
    const username = `uji-action-${suffix}`;
    const [user] = await db
      .insert(users)
      .values({
        orgId: org.id,
        groupId: group.id,
        roleId: role.id,
        username,
        name: "Pengguna Uji",
        passwordHash: "hash-fiktif",
      })
      .returning({ id: users.id });

    mocks.getFreshSession.mockResolvedValue({
      sessionId: "sesi-db-uji",
      user: {
        id: user.id,
        orgId: org.id,
        groupId: group.id,
        roleId: role.id,
        username,
        name: "Pengguna Uji",
        mustChangePassword: false,
      },
    });
    mocks.loadPermissions.mockResolvedValue({
      isDefaultAdmin: true,
      modules: {},
    });

    const newRoleName = `Peran Baru ${suffix}`;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const action = secureAction<{ name: string }, { id: string }>({
        kind: "write",
        module: "pengaturan",
        action: "tambah",
        schema,
        audit: {
          action: "pengaturan.tambah",
          entityType: "role",
          entityId: (data) => data.id,
        },
        handler: async ({
          db: tx,
          orgId,
          input,
        }): Promise<{ id: string }> => {
          const [created] = await tx
            .insert(roles)
            .values({ orgId, groupId: group.id, name: input.name })
            .returning({ id: roles.id });

          expect(created.id).toBeTruthy();
          throw new Error("gagal setelah menulis");
        },
      });

      await expect(action({ name: newRoleName })).resolves.toMatchObject({
        ok: false,
        code: "INTERNAL",
      });

      const leakedRoles = await db
        .select({ id: roles.id })
        .from(roles)
        .where(eq(roles.name, newRoleName));
      const logs = await db
        .select({ id: auditLogs.id })
        .from(auditLogs)
        .where(eq(auditLogs.orgId, org.id));

      expect(leakedRoles).toHaveLength(0);
      expect(logs).toHaveLength(0);
    } finally {
      errorSpy.mockRestore();
      await db.delete(auditLogs).where(eq(auditLogs.orgId, org.id));
      await db.delete(users).where(eq(users.id, user.id));
      await db.delete(roles).where(eq(roles.orgId, org.id));
      await db.delete(groups).where(eq(groups.orgId, org.id));
      await db.delete(organizations).where(eq(organizations.id, org.id));
    }
  },
);

itWithDatabase(
  "membatalkan perubahan handler saat audit write gagal",
  async () => {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
    const [org] = await db
      .insert(organizations)
      .values({
        name: "RT Uji Audit",
        slug: `uji-audit-${suffix}`,
        rt: "001",
        rw: "001",
      })
      .returning({ id: organizations.id });
    const [group] = await db.insert(groups)
      .values({ orgId: org.id, type: "bapak", name: "Bapak-bapak" })
      .returning({ id: groups.id });
    const [role] = await db
      .insert(roles)
      .values({ orgId: org.id, groupId: group.id, name: `Peran Uji ${suffix}` })
      .returning({ id: roles.id });
    const username = `uji-audit-${suffix}`;
    const [user] = await db
      .insert(users)
      .values({
        orgId: org.id,
        groupId: group.id,
        roleId: role.id,
        username,
        name: "Pengguna Uji",
        passwordHash: "hash-fiktif",
      })
      .returning({ id: users.id });

    mocks.getFreshSession.mockResolvedValue({
      sessionId: "sesi-db-uji",
      user: {
        id: user.id,
        orgId: org.id,
        groupId: group.id,
        roleId: role.id,
        username,
        name: "Pengguna Uji",
        mustChangePassword: false,
      },
    });
    mocks.loadPermissions.mockResolvedValue({
      isDefaultAdmin: true,
      modules: {},
    });

    const newRoleName = `Peran Audit Gagal ${suffix}`;
    const functionName = `reject_action_audit_${suffix}`;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await db.execute(
      sql.raw(`
        CREATE FUNCTION ${functionName}() RETURNS trigger AS $$
        BEGIN
          IF NEW.action = 'pengaturan.tambah.gagal' THEN
            RAISE EXCEPTION 'forced audit failure';
          END IF;
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
      `),
    );
    await db.execute(
      sql.raw(
        `CREATE TRIGGER ${functionName} BEFORE INSERT ON audit_logs ` +
          `FOR EACH ROW EXECUTE FUNCTION ${functionName}();`,
      ),
    );

    try {
      const action = secureAction<{ name: string }, { id: string }>({
        kind: "write",
        module: "pengaturan",
        action: "tambah",
        schema,
        audit: {
          action: "pengaturan.tambah.gagal",
          entityType: "role",
          entityId: (data) => data.id,
        },
        handler: async ({
          db: tx,
          orgId,
          input,
        }): Promise<{ id: string }> => {
          const [created] = await tx
            .insert(roles)
            .values({ orgId, groupId: group.id, name: input.name })
            .returning({ id: roles.id });
          return { id: created.id };
        },
      });

      await expect(action({ name: newRoleName })).resolves.toMatchObject({
        ok: false,
        code: "INTERNAL",
      });

      const leakedRoles = await db
        .select({ id: roles.id })
        .from(roles)
        .where(eq(roles.name, newRoleName));
      const logs = await db
        .select({ id: auditLogs.id })
        .from(auditLogs)
        .where(eq(auditLogs.orgId, org.id));

      expect(leakedRoles).toHaveLength(0);
      expect(logs).toHaveLength(0);
    } finally {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          await db.execute(
            sql.raw(`DROP TRIGGER IF EXISTS ${functionName} ON audit_logs;`),
          );
          await db.execute(
            sql.raw(`DROP FUNCTION IF EXISTS ${functionName}();`),
          );
          break;
        } catch (error) {
          const code = (error as { code?: unknown })?.code;
          if (code !== "40P01" || attempt === 2) {
            throw error;
          }
        }
      }
      errorSpy.mockRestore();
      await db.delete(auditLogs).where(eq(auditLogs.orgId, org.id));
      await db.delete(users).where(eq(users.id, user.id));
      await db.delete(roles).where(eq(roles.orgId, org.id));
      await db.delete(groups).where(eq(groups.orgId, org.id));
      await db.delete(organizations).where(eq(organizations.id, org.id));
    }
  },
);
