import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDatabase, getDb } from "@/db";
import { organizations, roles } from "@/modules/auth/schema";
import { scoped } from "./scope";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (testDatabaseUrl) {
  process.env.DATABASE_URL = testDatabaseUrl;
}
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

describe("scoped", () => {
  it("menimpa orgId dari input pada values", () => {
    const values = scoped("org-a").values(roles, {
      orgId: "org-b",
      name: "Peran Uji",
    });

    expect(values).toEqual({ orgId: "org-a", name: "Peran Uji" });
  });
});

describeWithDatabase("scoped dengan database", () => {
  const suffix = randomUUID();
  let orgAId: string;
  let orgBId: string;
  let roleAId: string;
  let roleBId: string;
  let roleAName: string;

  beforeAll(async () => {
    const db = getDb();
    const [orgA, orgB] = await db
      .insert(organizations)
      .values([
        {
          name: "RT Uji Scope A",
          slug: `uji-scope-a-${suffix}`,
          rt: "001",
          rw: "001",
        },
        {
          name: "RT Uji Scope B",
          slug: `uji-scope-b-${suffix}`,
          rt: "002",
          rw: "001",
        },
      ])
      .returning({ id: organizations.id });
    orgAId = orgA.id;
    orgBId = orgB.id;

    roleAName = `Peran A ${suffix}`;
    const [roleA, roleB] = await db
      .insert(roles)
      .values([
        { orgId: orgAId, name: roleAName },
        { orgId: orgBId, name: `Peran B ${suffix}` },
      ])
      .returning({ id: roles.id });
    roleAId = roleA.id;
    roleBId = roleB.id;
  });

  afterAll(async () => {
    const db = getDb();
    await db.delete(roles).where(inArray(roles.orgId, [orgAId, orgBId]));
    await db
      .delete(organizations)
      .where(inArray(organizations.id, [orgAId, orgBId]));
    await closeDatabase();
  });

  it("where selalu membatasi org_id dan menyembunyikan organisasi lain", async () => {
    const db = getDb();
    const rows = await db
      .select({ id: roles.id, orgId: roles.orgId })
      .from(roles)
      .where(scoped(orgAId).where(roles));

    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.orgId === orgAId)).toBe(true);
    expect(rows.map((row) => row.id)).toContain(roleAId);
    expect(rows.map((row) => row.id)).not.toContain(roleBId);
  });

  it("where menggabungkan kondisi tambahan setelah org_id", async () => {
    const db = getDb();
    const rows = await db
      .select({ id: roles.id })
      .from(roles)
      .where(scoped(orgAId).where(roles, eq(roles.name, roleAName)));

    expect(rows.map((row) => row.id)).toEqual([roleAId]);
  });

  it("values menimpa org_id saat data dimasukkan", async () => {
    const db = getDb();
    const values = scoped(orgAId).values(roles, {
      orgId: orgBId,
      name: `Peran Tambahan ${suffix}`,
    });

    const [inserted] = await db
      .insert(roles)
      .values(values)
      .returning({ orgId: roles.orgId });

    expect(inserted.orgId).toBe(orgAId);
  });
});
