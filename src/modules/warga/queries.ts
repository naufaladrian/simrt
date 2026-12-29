import "server-only";

import { PAGE_SIZE } from "@/lib/pagination";

import { asc, eq, ilike, isNotNull, isNull, or, sql } from "drizzle-orm";
import { residents } from "@/db/schema";
import { secureAction } from "@/lib/action";
import { groupScoped } from "@/lib/scope";
import {
  residentIdSchema,
  residentListSchema,
  residentSummarySchema,
} from "./validators";

const residentFields = {
  id: residents.id,
  name: residents.name,
  age: residents.age,
  address: residents.address,
  archivedAt: residents.archivedAt,
  archiveReason: residents.archiveReason,
};

const list = secureAction({
  kind: "read",
  module: "warga",
  action: "lihat",
  schema: residentListSchema,
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const status = input.status === "archived"
      ? isNotNull(residents.archivedAt)
      : isNull(residents.archivedAt);
    const conditions = [status];
    if (input.search) {
      const pattern = `%${input.search.replace(/[\\%_]/g, "\\$&")}%`;
      const match = or(ilike(residents.name, pattern), ilike(residents.address, pattern));
      if (match) conditions.push(match);
    }
    const [rows, [counts]] = await Promise.all([
      db.select(residentFields).from(residents)
        .where(scope.where(residents, ...conditions))
        .orderBy(asc(residents.name), asc(residents.id))
        .limit(PAGE_SIZE + 1).offset((input.page - 1) * PAGE_SIZE),
      db.select({
        active: sql<number>`count(*) filter (where ${residents.archivedAt} is null)`.mapWith(Number),
        archived: sql<number>`count(*) filter (where ${residents.archivedAt} is not null)`.mapWith(Number),
      }).from(residents).where(scope.where(residents)),
    ]);

    return { rows: rows.slice(0, PAGE_SIZE), counts, hasNext: rows.length > PAGE_SIZE };
  },
});

const get = secureAction({
  kind: "read",
  module: "warga",
  action: "lihat",
  schema: residentIdSchema,
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const [resident] = await db.select(residentFields).from(residents)
      .where(scope.where(residents, eq(residents.id, input.id)));
    return resident ?? null;
  },
});

const getActiveResidentCountAction = secureAction({
  kind: "read",
  module: "warga",
  action: "lihat",
  schema: residentSummarySchema,
  async handler({ db, orgId, groupId }) {
    const scope = groupScoped(orgId, groupId);
    const [row] = await db
      .select({ count: sql<number>`count(*)`.mapWith(Number) })
      .from(residents)
      .where(scope.where(residents, isNull(residents.archivedAt)));
    return row?.count ?? 0;
  },
});

export async function getActiveResidentCount(input: unknown) {
  "use server";
  return getActiveResidentCountAction(input);
}

export async function listResidents(input: unknown) {
  "use server";
  return list(input);
}

export async function getResident(input: unknown) {
  "use server";
  return get(input);
}

export type Resident = Pick<
  typeof residents.$inferSelect,
  keyof typeof residentFields
>;
