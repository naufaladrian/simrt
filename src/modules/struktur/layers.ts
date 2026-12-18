export type LayerNode = {
  id: string;
  parentId: string | null;
  layer: number | null;
};

export type NamedLayerNode = LayerNode & {
  name: string;
};

export type ManualLayerIssueReason =
  | "layer1-parent"
  | "missing-parent"
  | "parent-not-lower";

export type ManualLayerIssue<T extends LayerNode = LayerNode> = {
  position: T;
  reason: ManualLayerIssueReason;
};

function isExplicitLayer(layer: number | null): layer is number {
  return layer !== null && Number.isInteger(layer) && layer >= 1;
}

/**
 * Menghitung layer efektif seluruh jabatan aktif.
 * - layer null (Otomatis): tanpa atasan = Layer 1, selain itu layer atasan + 1.
 * - layer manual: memakai nilai layer yang tersimpan.
 * Siklus data lama dijaga agar tidak membuat proses tampilan berulang tanpa henti.
 */
export function computeEffectiveLayers(
  nodes: readonly LayerNode[],
): Map<string, number> {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const cache = new Map<string, number>();
  const visiting = new Set<string>();

  function resolve(id: string): number {
    const cached = cache.get(id);
    if (cached !== undefined) return cached;

    const node = byId.get(id);
    if (!node) return 1;
    if (visiting.has(id)) return 1;

    visiting.add(id);
    const parent =
      node.parentId !== null && node.parentId !== node.id
        ? byId.get(node.parentId)
        : undefined;
    const parentLayer = parent ? resolve(parent.id) : 0;
    const layer = isExplicitLayer(node.layer)
      ? node.layer
      : parent
        ? parentLayer + 1
        : 1;

    visiting.delete(id);
    cache.set(id, layer);
    return layer;
  }

  for (const node of nodes) {
    resolve(node.id);
  }

  return cache;
}

export function getEffectiveLayer(
  layers: ReadonlyMap<string, number>,
  id: string,
): number {
  return layers.get(id) ?? 1;
}

export function getMaxEffectiveLayer(
  layers: ReadonlyMap<string, number>,
): number {
  let max = 1;
  for (const layer of layers.values()) {
    if (layer > max) max = layer;
  }
  return max;
}

/**
 * Memeriksa aturan layer manual pada sekumpulan jabatan aktif:
 * - Layer 1 tidak boleh punya atasan.
 * - Layer 2 ke atas wajib punya atasan dari layer yang lebih rendah.
 */
export function findManualLayerIssues<T extends LayerNode>(
  nodes: readonly T[],
): ManualLayerIssue<T>[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const effective = computeEffectiveLayers(nodes);
  const issues: ManualLayerIssue<T>[] = [];

  for (const node of nodes) {
    if (!isExplicitLayer(node.layer)) continue;

    if (node.layer === 1) {
      if (node.parentId !== null) {
        issues.push({ position: node, reason: "layer1-parent" });
      }
      continue;
    }

    if (node.parentId === null) {
      issues.push({ position: node, reason: "missing-parent" });
      continue;
    }

    const parent = byId.get(node.parentId);
    if (!parent) {
      issues.push({ position: node, reason: "missing-parent" });
      continue;
    }

    const parentLayer = effective.get(parent.id) ?? 1;
    if (parentLayer >= node.layer) {
      issues.push({ position: node, reason: "parent-not-lower" });
    }
  }

  return issues;
}
