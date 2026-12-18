import type { StructurePosition } from "./types";

function comparePositions(a: StructurePosition, b: StructurePosition) {
  const timeDiff = a.createdAt.getTime() - b.createdAt.getTime();
  if (timeDiff !== 0) return timeDiff;
  return a.id.localeCompare(b.id);
}

export type PositionTreeNode = {
  position: StructurePosition;
  depth: number;
};

export type PositionHierarchy = {
  byId: Map<string, StructurePosition>;
  roots: StructurePosition[];
  childrenByParent: Map<string, StructurePosition[]>;
  flat: PositionTreeNode[];
  descendants: (id: string) => Set<string>;
};

export function buildPositionHierarchy(
  positions: StructurePosition[],
): PositionHierarchy {
  const sorted = [...positions].sort(comparePositions);
  const byId = new Map(sorted.map((position) => [position.id, position]));
  const childrenByParent = new Map<string, StructurePosition[]>();
  const roots: StructurePosition[] = [];

  for (const position of sorted) {
    const hasParent =
      position.parentId !== null &&
      position.parentId !== position.id &&
      byId.has(position.parentId);

    if (!hasParent) {
      roots.push(position);
      continue;
    }

    const parentId = position.parentId as string;
    const children = childrenByParent.get(parentId) ?? [];
    children.push(position);
    childrenByParent.set(parentId, children);
  }

  const flat: PositionTreeNode[] = [];
  const visited = new Set<string>();

  function visit(position: StructurePosition, depth: number) {
    if (visited.has(position.id)) return;
    visited.add(position.id);
    flat.push({ position, depth });
    for (const child of childrenByParent.get(position.id) ?? []) {
      visit(child, depth + 1);
    }
  }

  for (const root of roots) {
    visit(root, 0);
  }

  // Data lama yang tidak terhubung ke akar tetap ditampilkan sebagai akar
  // agar tidak hilang dari daftar, walau server mencegah siklus baru.
  for (const position of sorted) {
    if (!visited.has(position.id)) {
      visit(position, 0);
    }
  }

  function descendants(id: string): Set<string> {
    const result = new Set<string>();
    const queue = [...(childrenByParent.get(id) ?? [])];

    while (queue.length > 0) {
      const child = queue.shift();
      if (!child || result.has(child.id)) continue;
      result.add(child.id);
      queue.push(...(childrenByParent.get(child.id) ?? []));
    }

    return result;
  }

  return { byId, roots, childrenByParent, flat, descendants };
}

export function getParentCandidates(
  positions: StructurePosition[],
  positionId?: string,
): PositionTreeNode[] {
  const hierarchy = buildPositionHierarchy(positions);
  const blocked = positionId ? hierarchy.descendants(positionId) : new Set<string>();

  return hierarchy.flat.filter(({ position }) => {
    if (positionId && position.id === positionId) return false;
    if (blocked.has(position.id)) return false;
    return true;
  });
}
