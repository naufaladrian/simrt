import "server-only";

import { asc, desc, eq, isNull } from "drizzle-orm";
import { periods, positions, residents } from "@/db/schema";
import { secureAction } from "@/lib/action";
import { groupScoped } from "@/lib/scope";
import { DomainError, mapDomainError } from "./domain-error";
import { getPeriodStatus, todayIsoDate } from "./period";
import type { StructurePeriod } from "./types";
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
  StructureResidentOption,
} from "./types";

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
