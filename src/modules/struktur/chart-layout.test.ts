import { describe, expect, it, vi } from "vitest";

import { CHART_CARD_WIDTH, layoutChart } from "./chart-layout";
import { computeEffectiveLayers } from "./layers";
import type { StructurePosition } from "./types";

function position(
  id: string,
  overrides: Partial<StructurePosition> = {},
): StructurePosition {
  const date = new Date("2026-01-01T00:00:00Z");
  return {
    id,
    name: id,
    periodId: "periode",
    parentId: null,
    residentId: null,
    layer: null,
    residentName: null,
    residentArchivedAt: null,
    residentArchiveReason: null,
    createdAt: date,
    updatedAt: date,
    archivedAt: null,
    archiveReason: null,
    ...overrides,
  };
}

function layout(positions: StructurePosition[]) {
  return layoutChart(
    positions,
    computeEffectiveLayers(positions),
    new Map(positions.map((item) => [item.id, item])),
  );
}

describe("tata letak bagan", () => {
  it("menghasilkan bagan kosong jika belum ada jabatan", () => {
    expect(layout([])).toEqual({
      width: 0,
      height: 0,
      placements: [],
      edges: [],
    });
  });

  it("menempatkan jabatan setingkat tanpa tumpang tindih dan menghubungkannya ke atasan", () => {
    const chair = position("ketua");
    const secretary = position("sekretaris", { parentId: chair.id });
    const treasurer = position("bendahara", { parentId: chair.id });
    const { placements, edges, width, height } = layout([chair, secretary, treasurer]);
    const [parent, right, left] = placements;

    expect(right.layer).toBe(2);
    expect(left.y).toBe(right.y);
    expect(left.x + CHART_CARD_WIDTH).toBeLessThan(right.x);
    expect(right.x + CHART_CARD_WIDTH).toBeLessThan(width);
    expect(parent.y + parent.height).toBeLessThan(left.y);
    expect(left.y + left.height).toBeLessThan(height);
    expect(edges.map(({ from, to, skip }) => [from.position.id, to.position.id, skip]))
      .toEqual([[chair.id, treasurer.id, false], [chair.id, secretary.id, false]]);
  });

  it("merutekan hubungan yang melompati tingkat dan memberi ruang untuk pemegang jabatan terarsip", () => {
    const chair = position("ketua");
    const deputy = position("wakil", { parentId: chair.id });
    const coordinator = position("koordinator", {
      parentId: chair.id,
      layer: 3,
      residentId: "warga",
      residentArchivedAt: new Date("2026-02-01T00:00:00Z"),
    });
    const { placements, edges } = layout([chair, deputy, coordinator]);
    const edge = edges.find(({ to }) => to.position.id === coordinator.id);

    expect(placements[2].height).toBeGreaterThan(placements[1].height);
    expect(edge).toMatchObject({
      from: { layer: 1 },
      to: { layer: 3 },
      skip: true,
    });
    expect(edge?.path).toMatch(/^M .+ Q /);
    expect(edge?.path).not.toContain("NaN");
  });

  it("menerapkan tinggi kartu yang ditentukan tampilan publik", () => {
    const chair = position("ketua");
    const staff = position("staf", { parentId: chair.id, layer: 3 });
    const positions = [chair, staff];
    const getCardHeight = vi.fn(() => 112);
    const { placements } = layoutChart(
      positions,
      computeEffectiveLayers(positions),
      new Map(positions.map((item) => [item.id, item])),
      { getCardHeight },
    );

    expect(getCardHeight).toHaveBeenCalledWith(chair, 1, false);
    expect(getCardHeight).toHaveBeenCalledWith(staff, 3, true);
    expect(placements.map(({ height }) => height)).toEqual([112, 112]);
  });
});
