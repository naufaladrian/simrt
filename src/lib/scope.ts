import { and, eq, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";

// Tabel bisnis yang wajib memiliki kolom org_id.
export type OrgScopedTable = PgTable & { orgId: PgColumn };

/**
 * Helper query untuk tabel bisnis multi-RT. orgId selalu berasal dari sesi di
 * server, bukan dari input klien.
 */
export function scoped(orgId: string) {
  return {
    orgId,

    where<T extends OrgScopedTable>(table: T, ...conditions: SQL[]): SQL {
      const orgCondition = eq(table.orgId, orgId);

      if (conditions.length === 0) {
        return orgCondition;
      }

      return and(orgCondition, ...conditions) ?? orgCondition;
    },

    values<T extends OrgScopedTable, D extends Record<string, unknown>>(
      table: T,
      data: D,
    ): D & { orgId: string } {
      // Parameter tabel memastikan helper hanya dipakai untuk tabel ber-org_id.
      void table;
      return { ...data, orgId };
    },
  };
}

export type GroupScopedTable = OrgScopedTable & { groupId: PgColumn };

/** Membatasi data kelompok berdasarkan orgId dan groupId dari sesi server. */
export function groupScoped(orgId: string, groupId: string) {
  const orgScope = scoped(orgId);

  return {
    where<T extends GroupScopedTable>(table: T, ...conditions: SQL[]): SQL {
      return orgScope.where(table, eq(table.groupId, groupId), ...conditions);
    },

    values<T extends GroupScopedTable, D extends Record<string, unknown>>(
      table: T,
      data: D,
    ): Omit<D, "orgId" | "groupId"> & { orgId: string; groupId: string } {
      void table;
      return { ...data, orgId, groupId };
    },
  };
}
