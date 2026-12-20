import { z } from "zod";
import { computeEffectiveLayers } from "./layers";

export const publicStructureSnapshotSchema = z.object({
  period: z.object({
    name: z.string().min(1),
    startDate: z.iso.date(),
    endDate: z.iso.date(),
  }),
  positions: z.array(
    z.object({
      id: z.string().min(1),
      parentId: z.string().min(1).nullable(),
      name: z.string().min(1),
      layer: z.number().int().min(1),
      holderName: z.string().min(1).nullable(),
    }),
  ),
});

export type PublicStructureSnapshot = z.infer<typeof publicStructureSnapshotSchema>;
export type PublicStructureNode = PublicStructureSnapshot["positions"][number];
export type PublicStructurePeriod = PublicStructureSnapshot["period"];

export type SnapshotPositionInput = {
  id: string;
  name: string;
  parentId: string | null;
  layer: number | null;
  residentName: string | null;
  createdAt: Date;
  archivedAt: Date | null;
};

export type SnapshotPeriodInput = {
  name: string;
  startDate: string;
  endDate: string;
};

function comparePositionOrder(a: SnapshotPositionInput, b: SnapshotPositionInput) {
  const timeDiff = a.createdAt.getTime() - b.createdAt.getTime();
  if (timeDiff !== 0) return timeDiff;
  return a.id.localeCompare(b.id);
}

/**
 * Membuat salinan publik dari jabatan aktif. Hanya memuat data yang diperlukan
 * untuk merender bagan: nama jabatan, layer efektif, atasan, dan nama pemegang.
 */
export function buildPublicStructureSnapshot(
  period: SnapshotPeriodInput,
  positions: readonly SnapshotPositionInput[],
): PublicStructureSnapshot {
  const active = positions.filter((position) => position.archivedAt === null);
  const layers = computeEffectiveLayers(active);
  const ordered = [...active].sort(comparePositionOrder);
  const nodeIdByPositionId = new Map(
    ordered.map((position, index) => [position.id, `n${index + 1}`]),
  );

  return {
    period: {
      name: period.name,
      startDate: period.startDate,
      endDate: period.endDate,
    },
    positions: ordered.map((position) => ({
      id: nodeIdByPositionId.get(position.id) as string,
      parentId: position.parentId
        ? (nodeIdByPositionId.get(position.parentId) ?? null)
        : null,
      name: position.name,
      layer: layers.get(position.id) ?? 1,
      holderName: position.residentName?.trim() || null,
    })),
  };
}

export function parsePublicStructureSnapshot(
  value: unknown,
): PublicStructureSnapshot | null {
  const parsed = publicStructureSnapshotSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function publicStructureSnapshotsEqual(
  first: PublicStructureSnapshot,
  second: PublicStructureSnapshot,
): boolean {
  if (
    first.period.name !== second.period.name ||
    first.period.startDate !== second.period.startDate ||
    first.period.endDate !== second.period.endDate ||
    first.positions.length !== second.positions.length
  ) {
    return false;
  }

  return first.positions.every((position, index) => {
    const other = second.positions[index];
    return (
      other !== undefined &&
      position.id === other.id &&
      position.parentId === other.parentId &&
      position.name === other.name &&
      position.layer === other.layer &&
      position.holderName === other.holderName
    );
  });
}
