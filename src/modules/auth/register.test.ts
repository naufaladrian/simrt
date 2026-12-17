import { randomUUID } from "node:crypto";
import { eq, inArray, isNull, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  setDatabaseForTests,
  type Database,
  type DatabaseConnection,
} from "@/db";
import { createDatabase } from "@/db/client";
import { scoped } from "@/lib/scope";
import { requireTestDatabase } from "@/test/db";
import {
  createTemporaryDatabase,
  dropTemporaryDatabase,
  type TemporaryDatabase,
} from "@/test/temporary-database";
import { getDefaultRoles } from "./default-roles";
import { verifyPassword } from "./password";
import {
  REGISTRATION_CLOSED_MESSAGE,
  registerOrganization,
  type RegisterOrganizationResult,
} from "./register";
import {
  auditLogs,
  groups,
  organizations,
  ORGANIZATION_SLUG_UNIQUE_CONSTRAINT,
  rolePermissions,
  roles,
  sessions,
  USER_USERNAME_UNIQUE_CONSTRAINT,
  users,
} from "./schema";

const testDatabaseUrl = requireTestDatabase();
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

const PASSWORD = "KataSandi123";
const VALID_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

async function createSlugConflictTrigger(
  db: Database,
  functionName: string,
  predicate: string,
  constraint: string = ORGANIZATION_SLUG_UNIQUE_CONSTRAINT,
): Promise<void> {
  await db.execute(
    sql.raw(`
      CREATE FUNCTION ${functionName}() RETURNS trigger AS $$
      BEGIN
        IF NEW.slug ${predicate} THEN
          RAISE EXCEPTION 'forced slug conflict'
            USING ERRCODE = '23505',
                  CONSTRAINT = '${constraint}';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `),
  );
  await db.execute(
    sql.raw(
      `CREATE TRIGGER ${functionName} BEFORE INSERT ON organizations ` +
        `FOR EACH ROW EXECUTE FUNCTION ${functionName}();`,
    ),
  );
}

async function dropSlugConflictTrigger(
  db: Database,
  functionName: string,
): Promise<void> {
  await db.execute(
    sql.raw(`DROP TRIGGER IF EXISTS ${functionName} ON organizations;`),
  );
  await db.execute(
    sql.raw(`DROP FUNCTION IF EXISTS ${functionName}();`),
  );
}

async function createUserConflictTrigger(
  db: Database,
  functionName: string,
  predicate: string,
  constraint: string,
): Promise<void> {
  await db.execute(
    sql.raw(`
      CREATE FUNCTION ${functionName}() RETURNS trigger AS $$
      BEGIN
        IF NEW.username ${predicate} THEN
          RAISE EXCEPTION 'forced username conflict'
            USING ERRCODE = '23505',
                  CONSTRAINT = '${constraint}';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `),
  );
  await db.execute(
    sql.raw(
      `CREATE TRIGGER ${functionName} BEFORE INSERT ON users ` +
        `FOR EACH ROW EXECUTE FUNCTION ${functionName}();`,
    ),
  );
}

async function dropUserConflictTrigger(
  db: Database,
  functionName: string,
): Promise<void> {
  await db.execute(
    sql.raw(`DROP TRIGGER IF EXISTS ${functionName} ON users;`),
  );
  await db.execute(
    sql.raw(`DROP FUNCTION IF EXISTS ${functionName}();`),
  );
}

describeWithDatabase("registerOrganization", () => {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
  let temporary: TemporaryDatabase;
  let connection: DatabaseConnection;
  let db: Database;

  beforeAll(async () => {
    temporary = await createTemporaryDatabase(
      testDatabaseUrl as string,
      "simrt_register",
    );
    connection = temporary.connection;
    setDatabaseForTests(connection);
    db = connection.db;
  });

  beforeEach(async () => {
    // Setiap test dimulai dari database kosong agar registrasi pertama terbuka.
    await db.execute(
      sql.raw(`
        TRUNCATE TABLE
          audit_logs,
          sessions,
          users,
          role_permissions,
          roles,
          groups,
          organizations,
          cash_transactions,
          cash_categories,
          residents,
          rate_limits
        RESTART IDENTITY CASCADE
      `),
    );
  });

  afterAll(async () => {
    setDatabaseForTests(undefined);
    await connection.pool.end();
    await dropTemporaryDatabase(
      testDatabaseUrl as string,
      temporary.databaseName,
    );
  });

  it.each([
    { inputGroup: {}, expectedGroup: "bapak" },
    { inputGroup: { groupType: "ibu" }, expectedGroup: "ibu" },
  ])("membuat peran kedua kelompok dan admin kelompok $expectedGroup", async ({
    inputGroup,
    expectedGroup,
  }) => {
    const username = `admin-org-${expectedGroup}-${suffix}`;
    const orgName = `RT Register ${expectedGroup} ${suffix}`;
    const result = await registerOrganization({
      orgName,
      ...inputGroup,
      rt: "001",
      rw: "002",
      kelurahan: "Kelurahan Uji",
      kecamatan: "Kecamatan Uji",
      kota: "Kota Uji",
      admin: { name: "Admin Uji", username, password: PASSWORD },
    });

    if (!result.ok) {
      throw new Error(result.error);
    }

    const [org] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, result.data.orgId));

    expect(org.name).toBe(orgName);
    expect(org.slug).toBe(result.data.slug);
    expect(org.slug).toMatch(VALID_SLUG);
    expect(org.rt).toBe("001");
    expect(org.rw).toBe("002");
    expect(org.kelurahanDesa).toBe("Kelurahan Uji");

    const groupRows = await db
      .select({ id: groups.id, type: groups.type, name: groups.name })
      .from(groups)
      .where(scoped(org.id).where(groups))
      .orderBy(groups.type);
    expect(groupRows.map(({ type, name }) => ({ type, name }))).toEqual([
      { type: "bapak", name: "Bapak-bapak" },
      { type: "ibu", name: "Ibu-ibu" },
    ]);

    const roleRows = await db
      .select()
      .from(roles)
      .where(eq(roles.orgId, org.id));
    const permissionRows = await db
      .select()
      .from(rolePermissions)
      .where(eq(rolePermissions.orgId, org.id));

    const defaultRoles = getDefaultRoles();
    for (const group of groupRows) {
      const groupRoles = roleRows.filter((role) => role.groupId === group.id);
      expect(groupRoles).toHaveLength(defaultRoles.length);
      for (const expectedRole of defaultRoles) {
        const role = groupRoles.find((row) => row.name === expectedRole.name);
        expect(role?.isDefaultAdmin).toBe(expectedRole.isDefaultAdmin);
        const permissions = permissionRows
          .filter((permission) => permission.groupId === group.id && permission.roleId === role?.id)
          .map(({ module, action }) => ({ module, action }));
        expect(permissions).toHaveLength(expectedRole.permissions.length);
        expect(permissions).toEqual(expect.arrayContaining(expectedRole.permissions));
      }
    }

    const userRows = await db
      .select()
      .from(users)
      .where(eq(users.orgId, org.id));
    expect(userRows).toHaveLength(1);

    const adminGroup = groupRows.find((group) => group.type === expectedGroup);
    const adminRole = roleRows.find(
      (role) => role.isDefaultAdmin && role.groupId === adminGroup?.id,
    );
    expect(adminRole).toBeDefined();
    expect(userRows[0].groupId).toBe(adminGroup?.id);
    expect(userRows[0].roleId).toBe(adminRole?.id);
    expect(userRows[0].status).toBe("active");
    expect(userRows[0].username).toBe(username);
    expect(userRows[0].passwordHash).not.toBe(PASSWORD);
    await expect(
      verifyPassword(userRows[0].passwordHash, PASSWORD),
    ).resolves.toBe(true);

    const logRows = await db
      .select({ action: auditLogs.action, userId: auditLogs.userId })
      .from(auditLogs)
      .where(eq(auditLogs.orgId, org.id));
    expect(logRows.map((log) => log.action)).toContain("org.registered");
    expect(logRows[0].userId).toBe(userRows[0].id);
  });

  it("memakai rt dan rw saat nama tidak menghasilkan slug", async () => {
    const result = await registerOrganization({
      orgName: "!!!",
      rt: "040",
      rw: "041",
      admin: {
        name: "Admin Tanpa Nama",
        username: `admin-noslug-${suffix}`,
        password: PASSWORD,
      },
    });

    if (!result.ok) {
      throw new Error(result.error);
    }

    expect(result.data.slug).toBe("rt-040-rw-041");
  });

  it("menolak pendaftaran kedua tanpa membuat organisasi, akun, atau sesi baru", async () => {
    const first = await registerOrganization({
      orgName: `RT Pertama ${suffix}`,
      rt: "001",
      rw: "002",
      admin: {
        name: "Admin Pertama",
        username: `admin-first-${suffix}`,
        password: PASSWORD,
      },
    });

    if (!first.ok) {
      throw new Error(first.error);
    }

    const secondUsername = `admin-second-${suffix}`;
    const secondOrgName = `RT Kedua ${suffix}`;
    const second = await registerOrganization({
      orgName: secondOrgName,
      rt: "003",
      rw: "004",
      admin: {
        name: "Admin Kedua",
        username: secondUsername,
        password: PASSWORD,
      },
    });

    expect(second).toEqual({
      ok: false,
      error: REGISTRATION_CLOSED_MESSAGE,
      code: "REGISTRATION_CLOSED",
    });

    const orgRows = await db
      .select({ id: organizations.id, name: organizations.name })
      .from(organizations);
    expect(orgRows).toEqual([{ id: first.data.orgId, name: `RT Pertama ${suffix}` }]);
    expect(
      await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, secondUsername)),
    ).toHaveLength(0);
    expect(
      await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, `admin-first-${suffix}`)),
    ).toHaveLength(1);
    expect(
      await db.select({ id: sessions.id }).from(sessions),
    ).toHaveLength(1);
  });

  it("tetap menutup pendaftaran bila database lama berisi lebih dari satu organisasi", async () => {
    await db.insert(organizations).values([
      {
        name: `RT Lama A ${suffix}`,
        slug: `rt-lama-a-${suffix}`,
        rt: "001",
        rw: "001",
      },
      {
        name: `RT Lama B ${suffix}`,
        slug: `rt-lama-b-${suffix}`,
        rt: "002",
        rw: "001",
      },
    ]);

    const result = await registerOrganization({
      orgName: `RT Baru ${suffix}`,
      rt: "003",
      rw: "001",
      admin: {
        name: "Admin Baru",
        username: `admin-baru-${suffix}`,
        password: PASSWORD,
      },
    });

    expect(result).toEqual({
      ok: false,
      error: REGISTRATION_CLOSED_MESSAGE,
      code: "REGISTRATION_CLOSED",
    });
    expect(
      await db.select({ id: organizations.id }).from(organizations),
    ).toHaveLength(2);
    expect(await db.select({ id: users.id }).from(users)).toHaveLength(0);
    expect(await db.select({ id: sessions.id }).from(sessions)).toHaveLength(0);
  });

  it("rollback penuh saat pembuatan kelompok gagal dan pendaftaran berikutnya tetap bisa berhasil", async () => {
    const trigger = sql.identifier(`reject_registration_group_${suffix}`);
    const orgName = `Rollback Kelompok ${suffix}`;
    const username = `rollback-group-${suffix}`;

    await db.transaction(async (tx) => {
      await tx.execute(sql`
        CREATE FUNCTION ${trigger}() RETURNS trigger AS $$
        BEGIN
          IF NEW.type = 'ibu' AND EXISTS (
            SELECT 1 FROM organizations
            WHERE id = NEW.org_id AND name = TG_ARGV[0]
          ) THEN
            RAISE EXCEPTION 'forced group failure';
          END IF;
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql
      `);
      await tx.execute(sql`
        CREATE TRIGGER ${trigger} BEFORE INSERT ON groups
        FOR EACH ROW EXECUTE FUNCTION ${trigger}(${orgName})
      `.inlineParams());
    });

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await registerOrganization({
        orgName,
        rt: "003",
        rw: "004",
        admin: { name: "Admin Rollback", username, password: PASSWORD },
      });

      expect(result).toMatchObject({ ok: false, code: "INTERNAL" });
      expect(errorSpy).toHaveBeenCalledWith(
        "registerOrganization gagal:",
        expect.stringContaining("(P0001)"),
      );
      expect(
        await db
          .select({ id: organizations.id })
          .from(organizations)
          .where(eq(organizations.name, orgName)),
      ).toHaveLength(0);
      expect(
        await db.select({ id: users.id }).from(users).where(eq(users.username, username)),
      ).toHaveLength(0);

      const next = await registerOrganization({
        orgName: `Setelah Rollback ${suffix}`,
        rt: "005",
        rw: "006",
        admin: {
          name: "Admin Berhasil",
          username: `after-rollback-${suffix}`,
          password: PASSWORD,
        },
      });

      if (!next.ok) {
        throw new Error(next.error);
      }

      expect(
        await db
          .select({ id: organizations.id })
          .from(organizations)
          .where(eq(organizations.id, next.data.orgId)),
      ).toHaveLength(1);
    } finally {
      errorSpy.mockRestore();
      await db.transaction(async (tx) => {
        await tx.execute(sql`DROP TRIGGER ${trigger} ON groups`);
        await tx.execute(sql`DROP FUNCTION ${trigger}()`);
      });
    }
  });

  it("rollback penuh saat penulisan audit gagal", async () => {
    const functionName = `reject_registration_audit_${suffix}`;
    const orgName = `Rollback Audit ${suffix}`;
    const username = `rollback-admin-${suffix}`;
    const slugPrefix = "rollback-audit-";

    await db.execute(
      sql.raw(`
        CREATE FUNCTION ${functionName}() RETURNS trigger AS $$
        BEGIN
          IF NEW.action = 'org.registered'
             AND NEW.metadata->>'slug' LIKE '${slugPrefix}%' THEN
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
      const result = await registerOrganization({
        orgName,
        rt: "003",
        rw: "004",
        admin: {
          name: "Admin Rollback",
          username,
          password: PASSWORD,
        },
      });

      expect(result).toMatchObject({ ok: false, code: "INTERNAL" });

      const remainingOrgs = await db
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.name, orgName));
      const remainingUsers = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, username));
      const orphanRoles = await db
        .select({ id: roles.id })
        .from(roles)
        .leftJoin(organizations, eq(organizations.id, roles.orgId))
        .where(isNull(organizations.id));

      expect(remainingOrgs).toHaveLength(0);
      expect(remainingUsers).toHaveLength(0);
      expect(orphanRoles).toHaveLength(0);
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
    }
  });

  it("menghasilkan slug valid untuk nama reserved", async () => {
    const first = await registerOrganization({
      orgName: "Masuk",
      rt: "010",
      rw: "011",
      admin: {
        name: "Admin Slug",
        username: `slug-one-${suffix}`,
        password: PASSWORD,
      },
    });

    if (!first.ok) {
      throw new Error(first.error);
    }

    expect(first.data.slug).not.toBe("masuk");
    expect(first.data.slug).toMatch(/^masuk-\d+$/);
    expect(first.data.slug).toMatch(VALID_SLUG);
  });

  it("hanya satu pendaftaran bersamaan yang berhasil lewat dua koneksi terpisah", async () => {
    const connectionA = createDatabase(temporary.url, { max: 1 });
    const connectionB = createDatabase(temporary.url, { max: 1 });
    const functionName = `delay_registration_${suffix}`;
    const nameA = `RT Paralel A ${suffix}`;
    const nameB = `RT Paralel B ${suffix}`;
    const usernameA = `paralel-a-${suffix}`;
    const usernameB = `paralel-b-${suffix}`;

    await db.execute(
      sql.raw(`
        CREATE FUNCTION ${functionName}() RETURNS trigger AS $$
        BEGIN
          PERFORM pg_sleep(0.25);
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
      `),
    );
    await db.execute(
      sql.raw(
        `CREATE TRIGGER ${functionName} BEFORE INSERT ON organizations ` +
          `FOR EACH ROW EXECUTE FUNCTION ${functionName}();`,
      ),
    );

    try {
      const results = await Promise.all([
        registerOrganization(
          {
            orgName: nameA,
            rt: "014",
            rw: "015",
            admin: {
              name: "Admin Paralel A",
              username: usernameA,
              password: PASSWORD,
            },
          },
          connectionA.db,
        ),
        registerOrganization(
          {
            orgName: nameB,
            rt: "016",
            rw: "017",
            admin: {
              name: "Admin Paralel B",
              username: usernameB,
              password: PASSWORD,
            },
          },
          connectionB.db,
        ),
      ]);

      const successful = results.filter(
        (result): result is Extract<RegisterOrganizationResult, { ok: true }> =>
          result.ok,
      );
      const rejected = results.filter(
        (result): result is Extract<RegisterOrganizationResult, { ok: false }> =>
          !result.ok,
      );

      expect(successful).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0]).toEqual({
        ok: false,
        error: REGISTRATION_CLOSED_MESSAGE,
        code: "REGISTRATION_CLOSED",
      });

      const success = successful[0];
      const [winnerOrg] = await db
        .select({ id: organizations.id, name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, success.data.orgId));
      const winnerIsA = winnerOrg?.name === nameA;
      const loserName = winnerIsA ? nameB : nameA;
      const loserUsername = winnerIsA ? usernameB : usernameA;

      expect(await db.select({ id: organizations.id }).from(organizations)).toHaveLength(1);
      expect(winnerOrg?.name).toBe(winnerIsA ? nameA : nameB);
      const userRows = await db
        .select({ id: users.id, username: users.username })
        .from(users)
        .where(inArray(users.username, [usernameA, usernameB]));
      expect(userRows).toHaveLength(1);
      expect(userRows[0]?.username).not.toBe(loserUsername);
      expect(
        await db
          .select({ id: organizations.id })
          .from(organizations)
          .where(eq(organizations.name, loserName)),
      ).toHaveLength(0);
      expect(
        await db
          .select({ id: sessions.id })
          .from(sessions)
          .where(eq(sessions.userId, success.data.adminUserId)),
      ).toHaveLength(1);
      expect(await db.select({ id: sessions.id }).from(sessions)).toHaveLength(1);
      expect(
        await db
          .select({ id: auditLogs.id })
          .from(auditLogs)
          .where(eq(auditLogs.action, "org.registered")),
      ).toHaveLength(1);
    } finally {
      await dropSlugConflictTrigger(db, functionName);
      await connectionA.pool.end();
      await connectionB.pool.end();
    }
  });

  it("mengulang bentrok slug dengan akhiran acak", async () => {
    const base = `retry-slug-${suffix}`;
    const functionName = `force_slug_conflict_${suffix}`;

    await createSlugConflictTrigger(db, functionName, `= '${base}'`);

    try {
      const result = await registerOrganization({
        orgName: `Retry Slug ${suffix}`,
        rt: "016",
        rw: "017",
        admin: {
          name: "Admin Retry",
          username: `retry-admin-${suffix}`,
          password: PASSWORD,
        },
      });

      if (!result.ok) {
        throw new Error(result.error);
      }

      expect(result.data.slug).toMatch(
        new RegExp(`^${base}-[a-z0-9]{4}$`),
      );
    } finally {
      await dropSlugConflictTrigger(db, functionName);
    }
  });

  it("menyerah setelah sepuluh bentrok slug tanpa menyisakan data", async () => {
    const base = `conflict-slug-${suffix}`;
    const functionName = `always_conflict_slug_${suffix}`;
    const orgName = `Conflict Slug ${suffix}`;
    const username = `conflict-admin-${suffix}`;

    await createSlugConflictTrigger(db, functionName, `LIKE '${base}%'`);

    try {
      const result = await registerOrganization({
        orgName,
        rt: "018",
        rw: "019",
        admin: {
          name: "Admin Konflik",
          username,
          password: PASSWORD,
        },
      });

      expect(result).toEqual({
        ok: false,
        error: "Alamat halaman untuk RT ini sudah dipakai. Coba nama lain.",
        code: "SLUG_CONFLICT",
      });

      const remainingOrgs = await db
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.name, orgName));
      const remainingUsers = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, username));

      expect(remainingOrgs).toHaveLength(0);
      expect(remainingUsers).toHaveLength(0);
    } finally {
      await dropSlugConflictTrigger(db, functionName);
    }
  });

  it("mengembalikan INTERNAL untuk pelanggaran unik selain slug dan username", async () => {
    const base = `unknown-constraint-${suffix}`;
    const functionName = `unknown_constraint_slug_${suffix}`;
    const orgName = `Unknown Constraint ${suffix}`;
    const username = `unknown-admin-${suffix}`;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await createSlugConflictTrigger(
      db,
      functionName,
      `LIKE '${base}%'`,
      "organizations_other_unique",
    );

    try {
      const result = await registerOrganization({
        orgName,
        rt: "020",
        rw: "021",
        admin: {
          name: "Admin Asing",
          username,
          password: PASSWORD,
        },
      });

      expect(result).toMatchObject({ ok: false, code: "INTERNAL" });

      const remainingOrgs = await db
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.name, orgName));
      const remainingUsers = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, username));

      expect(remainingOrgs).toHaveLength(0);
      expect(remainingUsers).toHaveLength(0);
    } finally {
      errorSpy.mockRestore();
      await dropSlugConflictTrigger(db, functionName);
    }
  });

  it("mengembalikan USERNAME_TAKEN untuk bentrok username dari database", async () => {
    const base = `db-username-${suffix}`;
    const functionName = `force_username_conflict_${suffix}`;
    const orgName = `Username Conflict ${suffix}`;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await createUserConflictTrigger(
      db,
      functionName,
      `LIKE '${base}%'`,
      USER_USERNAME_UNIQUE_CONSTRAINT,
    );

    try {
      const result = await registerOrganization({
        orgName,
        rt: "030",
        rw: "031",
        admin: {
          name: "Admin Bentrok",
          username: `${base}-admin`,
          password: PASSWORD,
        },
      });

      expect(result).toMatchObject({
        ok: false,
        code: "USERNAME_TAKEN",
        error: "Username sudah digunakan",
      });

      const remainingOrgs = await db
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.name, orgName));

      expect(remainingOrgs).toHaveLength(0);
    } finally {
      errorSpy.mockRestore();
      await dropUserConflictTrigger(db, functionName);
    }
  });

  it("registrasi menyimpan sesi dalam transaksi", async () => {
    const username = `admin-cookie-${suffix}`;
    const result = await registerOrganization({
      orgName: `RT Cookie ${suffix}`,
      rt: "050",
      rw: "051",
      admin: { name: "Admin Cookie", username, password: PASSWORD },
    });

    if (!result.ok) {
      throw new Error(result.error);
    }

    const sessionRows = await db
      .select({ id: sessions.id, userId: sessions.userId, orgId: sessions.orgId })
      .from(sessions)
      .where(eq(sessions.userId, result.data.adminUserId));
    expect(sessionRows).toHaveLength(1);
    expect(sessionRows[0].orgId).toBe(result.data.orgId);
    expect(result.data.sessionToken).toBeTruthy();
    expect(result.data.sessionExpiresAt).toBeInstanceOf(Date);
  });
});
