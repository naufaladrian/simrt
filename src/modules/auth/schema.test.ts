import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { createDatabase } from "../../db/client";
import { requireTestDatabase } from "../../test/db";
import { auditLogs, groups, organizations, rolePermissions, roles, sessions, users } from "./schema";

const databaseUrl = requireTestDatabase();
const itWithDatabase = databaseUrl ? it : it.skip;

itWithDatabase("menolak tipe kelompok duplikat dalam satu organisasi", async () => {
  const { db, pool } = createDatabase(databaseUrl as string);

  try {
    await expect(db.transaction(async (tx) => {
      const [org] = await tx.insert(organizations).values({
        name: "RT Kelompok Fiktif",
        slug: randomUUID(),
        rt: "001",
        rw: "001",
      }).returning({ id: organizations.id });

      await tx.insert(groups).values([
        { orgId: org.id, type: "bapak", name: "Bapak-bapak" },
        { orgId: org.id, type: "bapak", name: "Nama Lain" },
      ]);
      tx.rollback();
    })).rejects.toMatchObject({
      cause: { code: "23505", constraint: "groups_org_id_type_unique" },
    });
  } finally {
    await pool.end();
  }
});

itWithDatabase("menolak relasi lintas kelompok dan organisasi serta mempertahankan audit", async () => {
  const { db, pool } = createDatabase(databaseUrl as string);
  const rollback = new Error("Uji skema selesai");

  try {
    await expect(db.transaction(async (tx) => {
      const [orgA, orgB] = await tx.insert(organizations).values([
        { name: "RT Fiktif A", slug: randomUUID(), rt: "001", rw: "001" },
        { name: "RT Fiktif B", slug: randomUUID(), rt: "002", rw: "001" },
      ]).returning({ id: organizations.id });
      const [groupA, groupB, groupIbu] = await tx.insert(groups).values([
        { orgId: orgA.id, type: "bapak", name: "Bapak-bapak" },
        { orgId: orgB.id, type: "bapak", name: "Bapak-bapak" },
        { orgId: orgA.id, type: "ibu", name: "Ibu-ibu" },
      ]).returning({ id: groups.id });
      const [roleA, roleB, roleIbu] = await tx.insert(roles).values([
        { name: "Peran Uji", orgId: orgA.id, groupId: groupA.id },
        { name: "Peran Uji", orgId: orgB.id, groupId: groupB.id },
        { name: "Peran Uji", orgId: orgA.id, groupId: groupIbu.id },
      ]).returning({ id: roles.id });
      const userValues = {
        orgId: orgA.id,
        groupId: groupA.id,
        roleId: roleA.id,
        username: `warga-${randomUUID()}`,
        name: "Warga Fiktif",
        passwordHash: "hash-fiktif",
      };
      const [userA] = await tx.insert(users).values(userValues).returning({ id: users.id });
      const auditValues = {
        action: "ubah",
        module: "pengaturan",
        entityType: "organisasi",
        entityId: orgA.id,
        orgId: orgA.id,
      };
      await tx.insert(auditLogs).values([auditValues, { ...auditValues, userId: userA.id }]);

      for (const otherRole of [roleIbu, roleB]) {
        await expect(tx.transaction(async (savepoint) => {
          await savepoint.update(users).set({ roleId: otherRole.id }).where(eq(users.id, userA.id));
        })).rejects.toMatchObject({ cause: { constraint: "users_org_id_group_id_role_id_fk" } });

        await expect(tx.transaction(async (savepoint) => {
          await savepoint.insert(rolePermissions).values({
            orgId: orgA.id, groupId: groupA.id, roleId: otherRole.id, module: "warga", action: "lihat",
          });
        })).rejects.toMatchObject({ cause: { constraint: "role_permissions_org_id_group_id_role_id_fk" } });
      }

      await expect(tx.transaction(async (savepoint) => {
        await savepoint.insert(roles).values({ orgId: orgA.id, groupId: groupB.id, name: "Peran Asing" });
      })).rejects.toMatchObject({ cause: { constraint: "roles_org_id_group_id_fk" } });

      await expect(tx.transaction(async (savepoint) => {
        await savepoint.insert(sessions).values({
          id: createHash("sha256").update(randomUUID()).digest("hex"),
          orgId: orgB.id,
          userId: userA.id,
          expiresAt: new Date(),
        });
      })).rejects.toMatchObject({ cause: { constraint: "sessions_org_id_user_id_fk" } });

      await expect(tx.transaction(async (savepoint) => {
        await savepoint.insert(auditLogs).values({ ...auditValues, orgId: orgB.id, userId: userA.id });
      })).rejects.toMatchObject({ cause: { constraint: "audit_logs_org_id_user_id_fk" } });

      await expect(tx.transaction(async (savepoint) => {
        await savepoint.delete(users).where(eq(users.id, userA.id));
      })).rejects.toMatchObject({ cause: { constraint: "audit_logs_org_id_user_id_fk" } });

      throw rollback;
    })).rejects.toBe(rollback);
  } finally {
    await pool.end();
  }
});
