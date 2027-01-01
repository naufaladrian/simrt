import type { StructurePosition } from "./types";

export function hasArchivedHolder(position: StructurePosition) {
  return position.residentId !== null && position.residentArchivedAt !== null;
}

export function comparePositionOrder(a: StructurePosition, b: StructurePosition) {
  const timeDiff = a.createdAt.getTime() - b.createdAt.getTime();
  if (timeDiff !== 0) return timeDiff;
  return a.id.localeCompare(b.id);
}
