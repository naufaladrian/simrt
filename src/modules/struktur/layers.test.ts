import { describe, expect, it } from "vitest";

import {
  computeEffectiveLayers,
  findManualLayerIssues,
  getMaxEffectiveLayer,
  type NamedLayerNode,
} from "./layers";

function node(
  id: string,
  parentId: string | null,
  layer: number | null,
): NamedLayerNode {
  return { id, name: `Jabatan ${id}`, parentId, layer };
}

describe("layer efektif jabatan", () => {
  it("menghitung mode otomatis dari atasan", () => {
    const layers = computeEffectiveLayers([
      node("ketua", null, null),
      node("wakil", "ketua", null),
      node("sekretaris", "wakil", null),
    ]);

    expect(layers.get("ketua")).toBe(1);
    expect(layers.get("wakil")).toBe(2);
    expect(layers.get("sekretaris")).toBe(3);
    expect(getMaxEffectiveLayer(layers)).toBe(3);
  });

  it("mendukung Layer 4 manual langsung ke Layer 1 dan turunan otomatis", () => {
    const nodes = [
      node("ketua", null, null),
      node("seksi", "ketua", 4),
      node("anggota", "seksi", null),
    ];
    const layers = computeEffectiveLayers(nodes);

    expect(layers.get("ketua")).toBe(1);
    expect(layers.get("seksi")).toBe(4);
    expect(layers.get("anggota")).toBe(5);
    expect(findManualLayerIssues(nodes)).toEqual([]);
  });

  it("menandai layer manual yang melanggar aturan atasan", () => {
    const layer1WithParent = findManualLayerIssues([
      node("ketua", null, null),
      node("salah", "ketua", 1),
    ]);
    expect(layer1WithParent).toMatchObject([
      { position: { id: "salah" }, reason: "layer1-parent" },
    ]);

    const withoutParent = findManualLayerIssues([node("tanpa", null, 2)]);
    expect(withoutParent).toMatchObject([
      { position: { id: "tanpa" }, reason: "missing-parent" },
    ]);

    const sameLayer = findManualLayerIssues([
      node("ketua", null, 1),
      node("manual2", "ketua", 2),
      node("manual2b", "manual2", 2),
    ]);
    expect(sameLayer).toMatchObject([
      { position: { id: "manual2b" }, reason: "parent-not-lower" },
    ]);

    const childNotHigher = findManualLayerIssues([
      node("ketua", null, null),
      node("seksi", "ketua", 4),
      node("staf", "seksi", 4),
    ]);
    expect(childNotHigher).toMatchObject([
      { position: { id: "staf" }, reason: "parent-not-lower" },
    ]);
  });

  it("tidak berulang tanpa henti pada data siklus lama", () => {
    const layers = computeEffectiveLayers([
      node("a", "b", null),
      node("b", "a", null),
    ]);

    expect(layers.get("a")).toBeGreaterThanOrEqual(1);
    expect(layers.get("b")).toBeGreaterThanOrEqual(1);
  });
});
