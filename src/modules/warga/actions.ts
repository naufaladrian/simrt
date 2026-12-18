"use server";

import "server-only";

import { eq, isNotNull, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { residents } from "@/db/schema";
import { secureAction, type WriteActionConfig } from "@/lib/action";
import type { ActionResult } from "@/lib/errors";
import { groupScoped } from "@/lib/scope";
import {
  archiveResidentSchema,
  residentFormSchema,
  residentIdSchema,
  updateResidentSchema,
} from "./validators";

type ResidentId = { id: string };

function residentWrite<TInput>(
  config: Omit<WriteActionConfig<TInput, ResidentId | undefined>, "kind" | "module" | "audit">,
  auditAction: string,
) {
  return async (input: unknown): Promise<ActionResult<ResidentId>> => {
    let missing = false;
    const run = secureAction<TInput, ResidentId | undefined>({
      kind: "write",
      module: "warga",
      ...config,
      audit: {
        action: auditAction,
        entityType: "warga",
        entityId(row) {
          if (!row) {
            // Batalkan transaksi sebelum audit ketika kondisi update gagal.
            missing = true;
            throw new Error("Data warga tidak tersedia.");
          }
          return row.id;
        },
      },
    });
    const result = await run(input);
    if (result.ok && result.data) {
      revalidatePath("/warga");
      revalidatePath("/beranda");
      return { ok: true, data: result.data };
    }
    if (missing || result.ok) {
      return { ok: false, code: "NOT_FOUND", error: "Data warga tidak tersedia." };
    }
    return result;
  };
}

const create = residentWrite({
  action: "tambah",
  schema: residentFormSchema,
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const [resident] = await db.insert(residents).values(scope.values(residents, input))
      .returning({ id: residents.id });
    return resident;
  },
}, "warga.tambah");

const update = residentWrite({
  action: "ubah",
  schema: updateResidentSchema,
  async handler({ db, orgId, groupId, input: { id, ...fields } }) {
    const scope = groupScoped(orgId, groupId);
    const [resident] = await db.update(residents)
      .set({ ...fields, updatedAt: new Date() })
      .where(scope.where(residents, eq(residents.id, id), isNull(residents.archivedAt)))
      .returning({ id: residents.id });
    return resident;
  },
}, "warga.ubah");

const archive = residentWrite({
  action: "arsip",
  schema: archiveResidentSchema,
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const now = new Date();
    const [resident] = await db.update(residents)
      .set({ archivedAt: now, archiveReason: input.reason, updatedAt: now })
      .where(scope.where(residents, eq(residents.id, input.id), isNull(residents.archivedAt)))
      .returning({ id: residents.id });
    return resident;
  },
}, "warga.arsip");

const restore = residentWrite({
  action: "arsip",
  schema: residentIdSchema,
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const [resident] = await db.update(residents)
      .set({ archivedAt: null, archiveReason: null, updatedAt: new Date() })
      .where(scope.where(residents, eq(residents.id, input.id), isNotNull(residents.archivedAt)))
      .returning({ id: residents.id });
    return resident;
  },
}, "warga.pulihkan");

export async function createResident(input: unknown) {
  return create(input);
}

export async function updateResident(input: unknown) {
  return update(input);
}

export async function archiveResident(input: unknown) {
  return archive(input);
}

export async function restoreResident(input: unknown) {
  return restore(input);
}
