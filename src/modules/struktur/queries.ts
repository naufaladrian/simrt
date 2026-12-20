import "server-only";

import { asc, desc, eq, isNull } from "drizzle-orm";
import { getDb, type Database, type DbTransaction } from "@/db";
import {
  groups,
  organizations,
  periods,
  positions,
  residents,
  structurePublications,
} from "@/db/schema";
import { secureAction } from "@/lib/action";
import { groupScoped, scoped } from "@/lib/scope";
import { DomainError, mapDomainError } from "./domain-error";
import { getPeriodStatus, todayIsoDate } from "./period";
import {
  parsePublicStructureSnapshot,
  type PublicStructureNode,
  type PublicStructurePeriod,
} from "./publication";
import type { StructurePeriod, StructurePublication } from "./types";
import { structureOverviewSchema } from "./validators";

const periodFields = {
  id: periods.id,
  name: periods.name,
  startDate: periods.startDate,
  endDate: periods.endDate,
  createdAt: periods.createdAt,
  updatedAt: periods.updatedAt,
};

const positionFields = {
  id: positions.id,
  periodId: positions.periodId,
  name: positions.name,
  parentId: positions.parentId,
  residentId: positions.residentId,
  layer: positions.layer,
  residentName: residents.name,
  residentArchivedAt: residents.archivedAt,
  residentArchiveReason: residents.archiveReason,
  createdAt: positions.createdAt,
  updatedAt: positions.updatedAt,
  archivedAt: positions.archivedAt,
  archiveReason: positions.archiveReason,
};

export type {
  StructurePeriod,
  StructurePosition,
  StructurePublication,
  StructureResidentOption,
} from "./types";

async function readPublication(
  db: Database | DbTransaction,
  scope: ReturnType<typeof groupScoped>,
): Promise<StructurePublication | null> {
  const [row] = await db
    .select({
      id: structurePublications.id,
      periodId: structurePublications.periodId,
      publishedAt: structurePublications.publishedAt,
      snapshot: structurePublications.snapshot,
    })
    .from(structurePublications)
    .where(scope.where(structurePublications))
    .limit(1);

  if (!row) return null;

  const snapshot = parsePublicStructureSnapshot(row.snapshot);
  if (!snapshot) {
    throw new DomainError(
      "INVALID_PUBLICATION",
      "Versi publik struktur tidak dapat dibaca.",
    );
  }

  return { ...row, snapshot };
}

const overview = secureAction({
  kind: "read",
  module: "struktur",
  action: "lihat",
  schema: structureOverviewSchema,
  mapError: mapDomainError,
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const periodRows = await db
      .select(periodFields)
      .from(periods)
      .where(scope.where(periods))
      .orderBy(desc(periods.startDate), desc(periods.createdAt), desc(periods.id));

    const publication = await readPublication(db, scope);

    let selectedPeriod: StructurePeriod | null = null;

    if (input.periodId) {
      selectedPeriod = periodRows.find((row) => row.id === input.periodId) ?? null;

      if (!selectedPeriod) {
        throw new DomainError("NOT_FOUND", "Periode tidak ditemukan.");
      }
    } else if (periodRows.length > 0) {
      const today = todayIsoDate();
      selectedPeriod =
        periodRows.find(
          (row) => getPeriodStatus(row.startDate, row.endDate, today) === "active",
        ) ?? periodRows[0];
    }

    if (!selectedPeriod) {
      return {
        periods: periodRows,
        selectedPeriod: null,
        positions: [],
        archivedPositions: [],
        activeResidents: [],
        publication,
      };
    }

    const [positionRows, residentRows] = await Promise.all([
      db
        .select(positionFields)
        .from(positions)
        .leftJoin(residents, eq(residents.id, positions.residentId))
        .where(scope.where(positions, eq(positions.periodId, selectedPeriod.id)))
        .orderBy(asc(positions.createdAt), asc(positions.id)),
      db
        .select({
          id: residents.id,
          name: residents.name,
          address: residents.address,
        })
        .from(residents)
        .where(scope.where(residents, isNull(residents.archivedAt)))
        .orderBy(asc(residents.name), asc(residents.id)),
    ]);

    return {
      periods: periodRows,
      selectedPeriod,
      positions: positionRows.filter((row) => row.archivedAt === null),
      archivedPositions: positionRows.filter((row) => row.archivedAt !== null),
      activeResidents: residentRows,
      publication,
    };
  },
});

export async function getStructureOverview(input: unknown) {
  "use server";
  return overview(input);
}

export async function listStructurePeriods(input: unknown = {}) {
  "use server";
  const result = await overview(input);
  if (!result.ok) return result;
  return { ok: true as const, data: result.data.periods };
}

export type PublicGroupStructure = {
  groupType: "bapak" | "ibu";
  groupLabel: string;
  period: PublicStructurePeriod;
  positions: PublicStructureNode[];
};

export type PublicStructurePublicationsState =
  | { status: "empty" }
  | { status: "ambiguous" }
  | { status: "ready"; groups: PublicGroupStructure[] };

const publicGroupLabels = {
  bapak: "Bapak-bapak",
  ibu: "Ibu-ibu",
} as const;

/**
 * Struktur pengurus yang dipublikasikan untuk organisasi tunggal. Hanya membaca
 * salinan publik dan tidak pernah mengambil data warga internal.
 */
export async function getPublicStructurePublications(): Promise<PublicStructurePublicationsState> {
  const db = getDb();

  return db.transaction(
    async (tx) => {
      const orgRows = await tx
        .select({ id: organizations.id })
        .from(organizations)
        .limit(2);

      if (orgRows.length === 0) {
        return { status: "empty" as const };
      }

      if (orgRows.length > 1) {
        return { status: "ambiguous" as const };
      }

      const orgId = orgRows[0].id;
      const rows = await tx
        .select({
          groupType: groups.type,
          snapshot: structurePublications.snapshot,
        })
        .from(structurePublications)
        .innerJoin(groups, eq(groups.id, structurePublications.groupId))
        .where(scoped(orgId).where(structurePublications))
        .orderBy(asc(groups.type), asc(groups.id));

      const publishedGroups: PublicGroupStructure[] = [];
      for (const row of rows) {
        const snapshot = parsePublicStructureSnapshot(row.snapshot);
        if (!snapshot) continue;
        const groupType = row.groupType === "bapak" ? "bapak" : "ibu";
        publishedGroups.push({
          groupType,
          groupLabel: publicGroupLabels[groupType],
          period: snapshot.period,
          positions: snapshot.positions,
        });
      }

      return { status: "ready" as const, groups: publishedGroups };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
