"use server";

import "server-only";

import { eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { Database, DbTransaction } from "@/db";
import {
  periods,
  positions,
  residents,
  structurePublications,
} from "@/db/schema";
import { secureAction } from "@/lib/action";
import type { ActionResult } from "@/lib/errors";
import { groupScoped } from "@/lib/scope";
import { DomainError, mapDomainError } from "./domain-error";
import { findManualLayerIssues } from "./layers";
import { buildPublicStructureSnapshot } from "./publication";
import {
  archivePositionSchema,
  assignPositionHolderSchema,
  periodFormSchema,
  positionFormSchema,
  publishStructureSchema,
  unpublishStructureSchema,
  updatePeriodSchema,
  updatePositionSchema,
} from "./validators";

type DbExecutor = Database | DbTransaction;
type PositionIdRow = { id: string };

const PERIOD_NOT_FOUND = "Periode tidak ditemukan.";
const POSITION_NOT_FOUND = "Jabatan tidak ditemukan.";
const NEW_POSITION_ID = "__new_position__";

async function revalidateAfterWrite<T>(
  result: ActionResult<T>,
): Promise<ActionResult<T>> {
  if (result.ok) {
    revalidatePath("/struktur");
  }

  return result;
}

async function revalidateAfterPublication<T>(
  result: ActionResult<T>,
): Promise<ActionResult<T>> {
  if (result.ok) {
    revalidatePath("/struktur");
    revalidatePath("/");
  }

  return result;
}

async function lockPeriod(
  db: DbExecutor,
  orgId: string,
  groupId: string,
  periodId: string,
) {
  const scope = groupScoped(orgId, groupId);
  const [period] = await db
    .select({ id: periods.id })
    .from(periods)
    .where(scope.where(periods, eq(periods.id, periodId)))
    .limit(1)
    .for("update");

  if (!period) {
    throw new DomainError("NOT_FOUND", PERIOD_NOT_FOUND);
  }

  return period;
}

type HierarchyPosition = {
  id: string;
  name: string;
  parentId: string | null;
  layer: number | null;
  archivedAt: Date | null;
};

async function readPeriodPositions(
  db: DbExecutor,
  orgId: string,
  groupId: string,
  periodId: string,
): Promise<HierarchyPosition[]> {
  const scope = groupScoped(orgId, groupId);
  return db
    .select({
      id: positions.id,
      name: positions.name,
      parentId: positions.parentId,
      layer: positions.layer,
      archivedAt: positions.archivedAt,
    })
    .from(positions)
    .where(scope.where(positions, eq(positions.periodId, periodId)));
}

function assertManualLayerRules<T extends HierarchyPosition>(
  nodes: readonly T[],
  targetId: string | null,
) {
  const activeNodes = nodes.filter((node) => node.archivedAt === null);
  const issues = findManualLayerIssues(activeNodes);
  if (issues.length === 0) return;

  const targetIssue = targetId
    ? issues.find((issue) => issue.position.id === targetId)
    : undefined;

  if (targetIssue) {
    const { position, reason } = targetIssue;
    if (reason === "layer1-parent") {
      throw new DomainError(
        "INVALID_LAYER",
        "Jabatan pada Layer 1 tidak boleh memiliki atasan.",
      );
    }
    if (reason === "missing-parent") {
      throw new DomainError(
        "INVALID_LAYER",
        `Jabatan pada Layer ${position.layer} wajib memiliki atasan dari layer yang lebih rendah.`,
      );
    }
    throw new DomainError(
      "INVALID_LAYER",
      `Atasan harus berada di layer yang lebih rendah daripada Layer ${position.layer}.`,
    );
  }

  const names = issues
    .map(({ position }) => `${position.name} (Layer ${position.layer})`)
    .join(", ");
  throw new DomainError(
    "INVALID_SUBORDINATE_LAYER",
    `Perubahan membuat layer manual jabatan berikut tidak valid: ${names}. Sesuaikan atasan atau layer jabatan tersebut terlebih dahulu.`,
  );
}

async function validateParent(
  db: DbExecutor,
  orgId: string,
  groupId: string,
  periodId: string,
  positionId: string | null,
  parentId: string | null,
) {
  if (!parentId) return;

  if (positionId && parentId === positionId) {
    throw new DomainError(
      "INVALID_PARENT",
      "Atasan tidak boleh jabatan itu sendiri.",
    );
  }

  const rows = await readPeriodPositions(db, orgId, groupId, periodId);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const parent = byId.get(parentId);

  if (!parent) {
    throw new DomainError(
      "INVALID_PARENT",
      "Atasan harus berasal dari periode yang sama.",
    );
  }

  if (parent.archivedAt !== null) {
    throw new DomainError(
      "INVALID_PARENT",
      "Atasan yang sudah diarsipkan tidak dapat dipilih.",
    );
  }

  if (!positionId) return;

  const seen = new Set<string>();
  let current: HierarchyPosition | undefined = parent;

  while (current) {
    if (current.id === positionId) {
      throw new DomainError(
        "HIERARCHY_CYCLE",
        "Atasan tidak boleh berasal dari turunan jabatan ini.",
      );
    }

    if (seen.has(current.id)) break;
    seen.add(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
}

async function validateResident(
  db: DbExecutor,
  orgId: string,
  groupId: string,
  residentId: string,
) {
  const scope = groupScoped(orgId, groupId);
  const [resident] = await db
    .select({ id: residents.id, archivedAt: residents.archivedAt })
    .from(residents)
    .where(scope.where(residents, eq(residents.id, residentId)))
    .limit(1)
    .for("share");

  if (!resident || resident.archivedAt !== null) {
    throw new DomainError(
      "INVALID_RESIDENT",
      "Pemegang jabatan harus warga aktif kelompok ini.",
    );
  }
}

const createPeriodAction = secureAction({
  kind: "write",
  module: "struktur",
  action: "tambah",
  schema: periodFormSchema,
  mapError: mapDomainError,
  audit: {
    action: "struktur.periode.tambah",
    entityType: "periode",
    entityId: (row: PositionIdRow) => row.id,
  },
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const [row] = await db
      .insert(periods)
      .values(scope.values(periods, input))
      .returning({ id: periods.id });

    return row;
  },
});

const updatePeriodAction = secureAction({
  kind: "write",
  module: "struktur",
  action: "ubah",
  schema: updatePeriodSchema,
  mapError: mapDomainError,
  audit: {
    action: "struktur.periode.ubah",
    entityType: "periode",
    entityId: (row: PositionIdRow) => row.id,
  },
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const { id, ...fields } = input;
    const [row] = await db
      .update(periods)
      .set({ ...fields, updatedAt: new Date() })
      .where(scope.where(periods, eq(periods.id, id)))
      .returning({ id: periods.id });

    if (!row) {
      throw new DomainError("NOT_FOUND", PERIOD_NOT_FOUND);
    }

    return row;
  },
});

const createPositionAction = secureAction({
  kind: "write",
  module: "struktur",
  action: "tambah",
  schema: positionFormSchema,
  mapError: mapDomainError,
  audit: {
    action: "struktur.jabatan.tambah",
    entityType: "jabatan",
    entityId: (row: PositionIdRow) => row.id,
  },
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    await lockPeriod(db, orgId, groupId, input.periodId);
    const parentId = input.parentId ?? null;
    const residentId = input.residentId ?? null;

    const layer = input.layer ?? null;

    await validateParent(
      db,
      orgId,
      groupId,
      input.periodId,
      null,
      parentId,
    );

    const periodPositions = await readPeriodPositions(
      db,
      orgId,
      groupId,
      input.periodId,
    );
    assertManualLayerRules(
      [
        ...periodPositions,
        {
          id: NEW_POSITION_ID,
          name: input.name,
          parentId,
          layer,
          archivedAt: null,
        },
      ],
      NEW_POSITION_ID,
    );

    if (residentId) {
      await validateResident(db, orgId, groupId, residentId);
    }

    const [row] = await db
      .insert(positions)
      .values(
        scope.values(positions, {
          periodId: input.periodId,
          name: input.name,
          parentId,
          residentId,
          layer,
        }),
      )
      .returning({ id: positions.id });

    return row;
  },
});

const updatePositionAction = secureAction({
  kind: "write",
  module: "struktur",
  action: "ubah",
  schema: updatePositionSchema,
  mapError: mapDomainError,
  audit: {
    action: "struktur.jabatan.ubah",
    entityType: "jabatan",
    entityId: (row: PositionIdRow) => row.id,
  },
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const [target] = await db
      .select({
        id: positions.id,
        periodId: positions.periodId,
        parentId: positions.parentId,
        residentId: positions.residentId,
        layer: positions.layer,
      })
      .from(positions)
      .where(
        scope.where(
          positions,
          eq(positions.id, input.id),
          isNull(positions.archivedAt),
        ),
      )
      .limit(1);

    if (!target) {
      throw new DomainError("NOT_FOUND", POSITION_NOT_FOUND);
    }

    await lockPeriod(db, orgId, groupId, target.periodId);

    const [lockedTarget] = await db
      .select({
        id: positions.id,
        parentId: positions.parentId,
        residentId: positions.residentId,
        layer: positions.layer,
      })
      .from(positions)
      .where(
        scope.where(
          positions,
          eq(positions.id, input.id),
          isNull(positions.archivedAt),
        ),
      )
      .limit(1)
      .for("update");

    if (!lockedTarget) {
      throw new DomainError("NOT_FOUND", POSITION_NOT_FOUND);
    }

    const parentId =
      input.parentId === undefined ? lockedTarget.parentId : input.parentId;
    const residentId =
      input.residentId === undefined
        ? lockedTarget.residentId
        : input.residentId;
    const layer =
      input.layer === undefined ? lockedTarget.layer : input.layer;

    await validateParent(
      db,
      orgId,
      groupId,
      target.periodId,
      lockedTarget.id,
      parentId,
    );

    const periodPositions = await readPeriodPositions(
      db,
      orgId,
      groupId,
      target.periodId,
    );
    assertManualLayerRules(
      periodPositions.map((row) =>
        row.id === lockedTarget.id
          ? { ...row, name: input.name, parentId, layer }
          : row,
      ),
      lockedTarget.id,
    );

    if (residentId && residentId !== lockedTarget.residentId) {
      await validateResident(db, orgId, groupId, residentId);
    }

    const [row] = await db
      .update(positions)
      .set({
        name: input.name,
        parentId,
        residentId,
        layer,
        updatedAt: new Date(),
      })
      .where(
        scope.where(
          positions,
          eq(positions.id, lockedTarget.id),
          isNull(positions.archivedAt),
        ),
      )
      .returning({ id: positions.id });

    if (!row) {
      throw new DomainError("NOT_FOUND", POSITION_NOT_FOUND);
    }

    return row;
  },
});

const assignPositionHolderAction = secureAction({
  kind: "write",
  module: "struktur",
  action: "ubah",
  schema: assignPositionHolderSchema,
  mapError: mapDomainError,
  audit: {
    action: "struktur.jabatan.ubah",
    entityType: "jabatan",
    entityId: (row: PositionIdRow) => row.id,
  },
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const [target] = await db
      .select({
        id: positions.id,
        periodId: positions.periodId,
        residentId: positions.residentId,
      })
      .from(positions)
      .where(
        scope.where(
          positions,
          eq(positions.id, input.id),
          isNull(positions.archivedAt),
        ),
      )
      .limit(1);

    if (!target) {
      throw new DomainError("NOT_FOUND", POSITION_NOT_FOUND);
    }

    await lockPeriod(db, orgId, groupId, target.periodId);

    const [lockedTarget] = await db
      .select({ id: positions.id, residentId: positions.residentId })
      .from(positions)
      .where(
        scope.where(
          positions,
          eq(positions.id, input.id),
          isNull(positions.archivedAt),
        ),
      )
      .limit(1)
      .for("update");

    if (!lockedTarget) {
      throw new DomainError("NOT_FOUND", POSITION_NOT_FOUND);
    }

    if (
      input.residentId &&
      input.residentId !== lockedTarget.residentId
    ) {
      await validateResident(db, orgId, groupId, input.residentId);
    }

    const [row] = await db
      .update(positions)
      .set({ residentId: input.residentId, updatedAt: new Date() })
      .where(
        scope.where(
          positions,
          eq(positions.id, lockedTarget.id),
          isNull(positions.archivedAt),
        ),
      )
      .returning({ id: positions.id });

    if (!row) {
      throw new DomainError("NOT_FOUND", POSITION_NOT_FOUND);
    }

    return row;
  },
});

const archivePositionAction = secureAction({
  kind: "write",
  module: "struktur",
  action: "arsip",
  schema: archivePositionSchema,
  mapError: mapDomainError,
  audit: {
    action: "struktur.jabatan.arsip",
    entityType: "jabatan",
    entityId: (row: PositionIdRow) => row.id,
  },
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const [target] = await db
      .select({ id: positions.id, periodId: positions.periodId })
      .from(positions)
      .where(
        scope.where(
          positions,
          eq(positions.id, input.id),
          isNull(positions.archivedAt),
        ),
      )
      .limit(1);

    if (!target) {
      throw new DomainError("NOT_FOUND", POSITION_NOT_FOUND);
    }

    await lockPeriod(db, orgId, groupId, target.periodId);

    const [lockedTarget] = await db
      .select({ id: positions.id })
      .from(positions)
      .where(
        scope.where(
          positions,
          eq(positions.id, input.id),
          isNull(positions.archivedAt),
        ),
      )
      .limit(1)
      .for("update");

    if (!lockedTarget) {
      throw new DomainError("NOT_FOUND", POSITION_NOT_FOUND);
    }

    const activeRows = await db
      .select({ id: positions.id, parentId: positions.parentId })
      .from(positions)
      .where(
        scope.where(
          positions,
          eq(positions.periodId, target.periodId),
          isNull(positions.archivedAt),
        ),
      );

    const childrenByParent = new Map<string, string[]>();
    for (const row of activeRows) {
      if (!row.parentId) continue;
      const list = childrenByParent.get(row.parentId) ?? [];
      list.push(row.id);
      childrenByParent.set(row.parentId, list);
    }

    if ((childrenByParent.get(lockedTarget.id) ?? []).length > 0) {
      throw new DomainError(
        "HAS_ACTIVE_SUBORDINATES",
        "Pindahkan jabatan bawahan terlebih dahulu sebelum mengarsipkan jabatan ini.",
      );
    }

    const now = new Date();
    const [row] = await db
      .update(positions)
      .set({
        archivedAt: now,
        archiveReason: input.reason,
        updatedAt: now,
      })
      .where(
        scope.where(
          positions,
          eq(positions.id, lockedTarget.id),
          isNull(positions.archivedAt),
        ),
      )
      .returning({ id: positions.id });

    if (!row) {
      throw new DomainError("NOT_FOUND", POSITION_NOT_FOUND);
    }

    return row;
  },
});

const publishStructureAction = secureAction({
  kind: "write",
  module: "struktur",
  action: "publikasi",
  schema: publishStructureSchema,
  mapError: mapDomainError,
  audit: {
    action: "struktur.publikasi.terbit",
    entityType: "struktur_publikasi",
    entityId: (row: {
      id: string;
      periodId: string;
      publishedAt: Date;
    }) => row.id,
    metadata: (row: { periodId: string; publishedAt: Date }) => ({
      periodId: row.periodId,
      publishedAt: row.publishedAt.toISOString(),
    }),
  },
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    await lockPeriod(db, orgId, groupId, input.periodId);

    const [period] = await db
      .select({
        id: periods.id,
        name: periods.name,
        startDate: periods.startDate,
        endDate: periods.endDate,
      })
      .from(periods)
      .where(scope.where(periods, eq(periods.id, input.periodId)))
      .limit(1);

    if (!period) {
      throw new DomainError("NOT_FOUND", PERIOD_NOT_FOUND);
    }

    const positionRows = await db
      .select({
        id: positions.id,
        name: positions.name,
        parentId: positions.parentId,
        layer: positions.layer,
        residentName: residents.name,
        createdAt: positions.createdAt,
        archivedAt: positions.archivedAt,
      })
      .from(positions)
      .leftJoin(residents, eq(residents.id, positions.residentId))
      .where(
        scope.where(
          positions,
          eq(positions.periodId, period.id),
          isNull(positions.archivedAt),
        ),
      );

    const snapshot = buildPublicStructureSnapshot(period, positionRows);
    const publishedAt = new Date();

    const [row] = await db
      .insert(structurePublications)
      .values(
        scope.values(structurePublications, {
          periodId: period.id,
          publishedAt,
          snapshot,
        }),
      )
      .onConflictDoUpdate({
        target: [
          structurePublications.orgId,
          structurePublications.groupId,
        ],
        set: {
          periodId: period.id,
          publishedAt,
          snapshot,
        },
      })
      .returning({
        id: structurePublications.id,
        periodId: structurePublications.periodId,
        publishedAt: structurePublications.publishedAt,
      });

    return row;
  },
});

const unpublishStructureAction = secureAction({
  kind: "write",
  module: "struktur",
  action: "publikasi",
  schema: unpublishStructureSchema,
  mapError: mapDomainError,
  audit: {
    action: "struktur.publikasi.tarik",
    entityType: "struktur_publikasi",
    entityId: (row: { id: string; periodId: string }) => row.id,
    metadata: (row: { periodId: string }) => ({
      periodId: row.periodId,
    }),
  },
  async handler({ db, orgId, groupId }) {
    const scope = groupScoped(orgId, groupId);
    const [existing] = await db
      .select({
        id: structurePublications.id,
        periodId: structurePublications.periodId,
      })
      .from(structurePublications)
      .where(scope.where(structurePublications))
      .limit(1)
      .for("update");

    if (!existing) {
      throw new DomainError(
        "NOT_PUBLISHED",
        "Struktur pengurus belum dipublikasikan.",
      );
    }

    await db
      .delete(structurePublications)
      .where(
        scope.where(
          structurePublications,
          eq(structurePublications.id, existing.id),
        ),
      );

    return existing;
  },
});

export async function publishStructure(input: unknown) {
  return revalidateAfterPublication(await publishStructureAction(input));
}

export async function unpublishStructure(input: unknown) {
  return revalidateAfterPublication(await unpublishStructureAction(input));
}

export async function createPeriod(input: unknown) {
  return revalidateAfterWrite(await createPeriodAction(input));
}

export async function updatePeriod(input: unknown) {
  return revalidateAfterWrite(await updatePeriodAction(input));
}

export async function createPosition(input: unknown) {
  return revalidateAfterWrite(await createPositionAction(input));
}

export async function updatePosition(input: unknown) {
  return revalidateAfterWrite(await updatePositionAction(input));
}

export async function assignPositionHolder(input: unknown) {
  return revalidateAfterWrite(await assignPositionHolderAction(input));
}

export async function archivePosition(input: unknown) {
  return revalidateAfterWrite(await archivePositionAction(input));
}
