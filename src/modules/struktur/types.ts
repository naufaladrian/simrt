export type StructurePeriod = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  createdAt: Date;
  updatedAt: Date;
};

export type StructurePosition = {
  id: string;
  periodId: string;
  name: string;
  parentId: string | null;
  residentId: string | null;
  /** null berarti layer dihitung otomatis dari atasan. */
  layer: number | null;
  residentName: string | null;
  residentArchivedAt: Date | null;
  residentArchiveReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
  archiveReason: string | null;
};

export type StructureResidentOption = {
  id: string;
  name: string;
  address: string | null;
};

export type StructurePublication = {
  id: string;
  periodId: string;
  publishedAt: Date;
  snapshot: import("./publication").PublicStructureSnapshot;
};
