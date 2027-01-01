import { getEffectiveLayer, getMaxEffectiveLayer } from "./layers";
import { comparePositionOrder, hasArchivedHolder } from "./position";
import type { StructurePosition } from "./types";

export const CHART_CARD_WIDTH = 208;
const CHART_CARD_BASE_HEIGHT = 152;
const CHART_CARD_ARCHIVED_EXTRA = 20;
const CHART_CARD_SKIP_EXTRA = 16;
const CHART_GAP_X = 28;
const CHART_GAP_Y = 72;
const CHART_CORNER_RADIUS = 10;
const CHART_TRACK_PAD = 18;
const CHART_TRACK_SPACING = 12;
const CHART_PAD_X = 28;
const CHART_PAD_Y = 20;

export type ChartPlacement = {
  position: StructurePosition;
  layer: number;
  x: number;
  y: number;
  height: number;
};

export type ChartEdge = {
  from: ChartPlacement;
  to: ChartPlacement;
  skip: boolean;
  path: string;
};

type ChartRelation = {
  parent: StructurePosition;
  child: StructurePosition;
  fromLayer: number;
  toLayer: number;
  parentCenterX: number;
  childCenterX: number;
};

type TrackKind = "skipStart" | "normal" | "skipEnd";

type TrackRequest = {
  key: string;
  kind: TrackKind;
  sortX: number;
};

type NormalGroup = {
  key: string;
  fromLayer: number;
  children: ChartRelation[];
  trackKey: string | null;
};

type SkipGroup = {
  key: string;
  fromLayer: number;
  toLayer: number;
  laneX: number;
  children: ChartRelation[];
  startTrackKey: string | null;
  endTrackKey: string | null;
};

const trackKindOrder: Record<TrackKind, number> = {
  skipStart: 0,
  normal: 1,
  skipEnd: 2,
};

export type ChartLayout = {
  width: number;
  height: number;
  placements: ChartPlacement[];
  edges: ChartEdge[];
};

export type ChartLayoutOptions = {
  getCardHeight?: (
    position: StructurePosition,
    layer: number,
    skipsLayer: boolean,
  ) => number;
};

export function isSkippingLayer(
  position: StructurePosition,
  layer: number,
  layers: ReadonlyMap<string, number>,
  byId: ReadonlyMap<string, StructurePosition>,
) {
  const parent = position.parentId ? byId.get(position.parentId) : undefined;
  return (
    parent !== undefined &&
    layer > getEffectiveLayer(layers, parent.id) + 1
  );
}

function getChartCardHeight(
  position: StructurePosition,
  skipParent: boolean,
) {
  return (
    CHART_CARD_BASE_HEIGHT +
    (hasArchivedHolder(position) ? CHART_CARD_ARCHIVED_EXTRA : 0) +
    (skipParent ? CHART_CARD_SKIP_EXTRA : 0)
  );
}

function formatCoordinate(value: number) {
  return Math.round(value * 100) / 100;
}

function simplifyPoints(points: Array<[number, number]>) {
  const deduped: Array<[number, number]> = [];
  for (const point of points) {
    const last = deduped[deduped.length - 1];
    if (
      !last ||
      Math.abs(last[0] - point[0]) > 0.01 ||
      Math.abs(last[1] - point[1]) > 0.01
    ) {
      deduped.push(point);
    }
  }
  if (deduped.length <= 2) return deduped;

  const simplified: Array<[number, number]> = [deduped[0]];
  for (let index = 1; index < deduped.length - 1; index += 1) {
    const previous = simplified[simplified.length - 1];
    const current = deduped[index];
    const next = deduped[index + 1];
    const sameX =
      Math.abs(previous[0] - current[0]) < 0.01 &&
      Math.abs(current[0] - next[0]) < 0.01;
    const sameY =
      Math.abs(previous[1] - current[1]) < 0.01 &&
      Math.abs(current[1] - next[1]) < 0.01;
    if (!sameX && !sameY) simplified.push(current);
  }
  simplified.push(deduped[deduped.length - 1]);
  return simplified;
}

function roundedPath(points: Array<[number, number]>) {
  const simplified = simplifyPoints(points);
  if (simplified.length === 0) return "";

  const first = simplified[0];
  let path = `M ${formatCoordinate(first[0])} ${formatCoordinate(first[1])}`;

  for (let index = 1; index < simplified.length - 1; index += 1) {
    const previous = simplified[index - 1];
    const corner = simplified[index];
    const next = simplified[index + 1];
    const incomingX = Math.sign(corner[0] - previous[0]);
    const incomingY = Math.sign(corner[1] - previous[1]);
    const outgoingX = Math.sign(next[0] - corner[0]);
    const outgoingY = Math.sign(next[1] - corner[1]);
    const incomingLength =
      Math.abs(corner[0] - previous[0]) + Math.abs(corner[1] - previous[1]);
    const outgoingLength =
      Math.abs(next[0] - corner[0]) + Math.abs(next[1] - corner[1]);
    const radius = Math.min(
      CHART_CORNER_RADIUS,
      incomingLength / 2,
      outgoingLength / 2,
    );

    if (radius < 0.5) {
      path += ` L ${formatCoordinate(corner[0])} ${formatCoordinate(corner[1])}`;
      continue;
    }

    const beforeX = corner[0] - incomingX * radius;
    const beforeY = corner[1] - incomingY * radius;
    const afterX = corner[0] + outgoingX * radius;
    const afterY = corner[1] + outgoingY * radius;
    path +=
      ` L ${formatCoordinate(beforeX)} ${formatCoordinate(beforeY)}` +
      ` Q ${formatCoordinate(corner[0])} ${formatCoordinate(corner[1])}` +
      ` ${formatCoordinate(afterX)} ${formatCoordinate(afterY)}`;
  }

  const last = simplified[simplified.length - 1];
  path += ` L ${formatCoordinate(last[0])} ${formatCoordinate(last[1])}`;
  return path;
}

export function layoutChart(
  positions: StructurePosition[],
  layers: ReadonlyMap<string, number>,
  byId: ReadonlyMap<string, StructurePosition>,
  options: ChartLayoutOptions = {},
): ChartLayout {
  if (positions.length === 0) {
    return { width: 0, height: 0, placements: [], edges: [] };
  }

  const maxLayer = getMaxEffectiveLayer(layers);
  const rows: StructurePosition[][] = Array.from(
    { length: maxLayer },
    () => [],
  );
  const ordered = [...positions].sort(comparePositionOrder);
  const layerById = new Map<string, number>();

  for (const position of ordered) {
    const layer = Math.min(
      Math.max(getEffectiveLayer(layers, position.id), 1),
      maxLayer,
    );
    layerById.set(position.id, layer);
    rows[layer - 1].push(position);
  }

  const heightById = new Map<string, number>();
  for (const position of ordered) {
    const layer = layerById.get(position.id) ?? 1;
    const skipsLayer = isSkippingLayer(position, layer, layers, byId);
    heightById.set(
      position.id,
      options.getCardHeight?.(position, layer, skipsLayer) ??
        getChartCardHeight(position, skipsLayer),
    );
  }

  const rowHeights = rows.map((row) =>
    row.length === 0
      ? 0
      : Math.max(
          ...row.map(
            (position) =>
              heightById.get(position.id) ?? CHART_CARD_BASE_HEIGHT,
          ),
        ),
  );

  const xById = new Map<string, number>();

  for (let layer = 1; layer <= maxLayer; layer += 1) {
    const row = rows[layer - 1];
    if (row.length === 0) continue;

    const items = row.map((position, index) => {
      const parent = position.parentId
        ? byId.get(position.parentId)
        : undefined;
      const parentX = parent ? xById.get(parent.id) : undefined;
      return {
        position,
        index,
        desired: parentX ?? 0,
        x: 0,
      };
    });

    items.sort(
      (a, b) => a.desired - b.desired || a.index - b.index,
    );

    let cursor = 0;
    for (const item of items) {
      item.x = cursor;
      cursor += CHART_CARD_WIDTH + CHART_GAP_X;
    }

    const actualCenter =
      items.reduce((sum, item) => sum + item.x + CHART_CARD_WIDTH / 2, 0) /
      items.length;
    const desiredCenter =
      items.reduce(
        (sum, item) => sum + item.desired + CHART_CARD_WIDTH / 2,
        0,
      ) / items.length;
    const shift = desiredCenter - actualCenter;

    for (const item of items) {
      xById.set(item.position.id, item.x + shift);
    }
  }

  const xs = [...xById.values()];
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs.map((x) => x + CHART_CARD_WIDTH));
  const normalizeShift = CHART_PAD_X - minX;
  for (const [id, x] of xById) {
    xById.set(id, x + normalizeShift);
  }

  const width = maxX - minX + CHART_PAD_X * 2;
  const centerXById = (id: string) =>
    (xById.get(id) ?? CHART_PAD_X) + CHART_CARD_WIDTH / 2;

  const relations: ChartRelation[] = [];
  for (const child of ordered) {
    if (!child.parentId) continue;
    const parent = byId.get(child.parentId);
    if (!parent) continue;
    const fromLayer = layerById.get(parent.id);
    const toLayer = layerById.get(child.id);
    if (fromLayer === undefined || toLayer === undefined) continue;
    relations.push({
      parent,
      child,
      fromLayer,
      toLayer,
      parentCenterX: centerXById(parent.id),
      childCenterX: centerXById(child.id),
    });
  }

  const normalGroupMap = new Map<string, NormalGroup>();
  const skipGroupMap = new Map<string, SkipGroup>();
  const fallbackRelations: ChartRelation[] = [];

  for (const relation of relations) {
    if (relation.toLayer > relation.fromLayer + 1) {
      const key = `skip:${relation.parent.id}:${relation.toLayer}`;
      let group = skipGroupMap.get(key);
      if (!group) {
        group = {
          key,
          fromLayer: relation.fromLayer,
          toLayer: relation.toLayer,
          laneX: relation.parentCenterX,
          children: [],
          startTrackKey: null,
          endTrackKey: null,
        };
        skipGroupMap.set(key, group);
      }
      group.children.push(relation);
    } else if (relation.toLayer === relation.fromLayer + 1) {
      const key = `normal:${relation.parent.id}:${relation.fromLayer}`;
      let group = normalGroupMap.get(key);
      if (!group) {
        group = {
          key,
          fromLayer: relation.fromLayer,
          children: [],
          trackKey: null,
        };
        normalGroupMap.set(key, group);
      }
      group.children.push(relation);
    } else {
      fallbackRelations.push(relation);
    }
  }

  function getBlockedIntervals(fromLayer: number, toLayer: number) {
    const margin = 14;
    const blocked: Array<[number, number]> = [];
    for (let layer = fromLayer + 1; layer < toLayer; layer += 1) {
      for (const node of rows[layer - 1] ?? []) {
        const x = xById.get(node.id);
        if (x === undefined) continue;
        blocked.push([x - margin, x + CHART_CARD_WIDTH + margin]);
      }
    }
    return blocked;
  }

  function isLaneFree(laneX: number, blocked: Array<[number, number]>) {
    return (
      laneX >= 12 &&
      laneX <= width - 12 &&
      !blocked.some(([left, right]) => laneX > left && laneX < right)
    );
  }

  function findSkipLane(
    parentCenterX: number,
    childCenters: number[],
    fromLayer: number,
    toLayer: number,
  ) {
    const blocked = getBlockedIntervals(fromLayer, toLayer);
    if (isLaneFree(parentCenterX, blocked)) return parentCenterX;

    const targetX =
      childCenters.reduce((sum, value) => sum + value, 0) /
      Math.max(childCenters.length, 1);
    const candidates = new Set<number>([
      Math.round((parentCenterX + targetX) / 2),
      Math.round(parentCenterX),
      ...childCenters.map((value) => Math.round(value)),
      Math.round(Math.min(parentCenterX, ...childCenters) - 24),
      Math.round(Math.max(parentCenterX, ...childCenters) + 24),
    ]);
    for (const [left, right] of blocked) {
      candidates.add(Math.round(left - 14));
      candidates.add(Math.round(right + 14));
    }

    let best: { x: number; cost: number } | null = null;
    for (const x of candidates) {
      if (!isLaneFree(x, blocked)) continue;
      const cost = Math.abs(x - parentCenterX) + 0.01 * Math.abs(x - targetX);
      if (!best || cost < best.cost) best = { x, cost };
    }

    return best
      ? best.x
      : parentCenterX <= width / 2
        ? width - 14
        : 14;
  }

  const skipGroups = [...skipGroupMap.values()];
  for (const group of skipGroups) {
    group.laneX = findSkipLane(
      group.children[0].parentCenterX,
      group.children.map((relation) => relation.childCenterX),
      group.fromLayer,
      group.toLayer,
    );
  }

  const tracksByGap = new Map<number, TrackRequest[]>();
  function requestTrack(
    gapLayer: number,
    key: string,
    kind: TrackKind,
    sortX: number,
  ) {
    if (gapLayer < 1 || gapLayer >= maxLayer) return null;
    const requests = tracksByGap.get(gapLayer) ?? [];
    requests.push({ key, kind, sortX });
    tracksByGap.set(gapLayer, requests);
    return key;
  }

  const normalGroups = [...normalGroupMap.values()];
  for (const group of normalGroups) {
    const relation = group.children[0];
    group.trackKey = requestTrack(
      group.fromLayer,
      `${group.key}:track`,
      "normal",
      relation.parentCenterX,
    );
  }

  for (const group of skipGroups) {
    const parentCenterX = group.children[0].parentCenterX;
    if (Math.abs(group.laneX - parentCenterX) > 0.5) {
      group.startTrackKey = requestTrack(
        group.fromLayer,
        `${group.key}:start`,
        "skipStart",
        group.laneX,
      );
    }
    if (
      group.children.some(
        (relation) => Math.abs(relation.childCenterX - group.laneX) > 0.5,
      )
    ) {
      group.endTrackKey = requestTrack(
        group.toLayer - 1,
        `${group.key}:end`,
        "skipEnd",
        group.laneX,
      );
    }
  }

  const tracksByGapSorted = new Map<number, TrackRequest[]>();
  for (const [gapLayer, requests] of tracksByGap) {
    const sorted = [...requests].sort(
      (a, b) =>
        trackKindOrder[a.kind] - trackKindOrder[b.kind] ||
        a.sortX - b.sortX ||
        a.key.localeCompare(b.key),
    );
    tracksByGapSorted.set(gapLayer, sorted);
  }

  const gapHeights = new Map<number, number>();
  for (let layer = 1; layer < maxLayer; layer += 1) {
    const trackCount = tracksByGapSorted.get(layer)?.length ?? 0;
    const requiredHeight =
      trackCount <= 1
        ? 0
        : CHART_TRACK_PAD * 2 + (trackCount - 1) * CHART_TRACK_SPACING;
    gapHeights.set(layer, Math.max(CHART_GAP_Y, requiredHeight));
  }

  const yByLayer = new Map<number, number>();
  let currentY = CHART_PAD_Y;
  for (let layer = 1; layer <= maxLayer; layer += 1) {
    yByLayer.set(layer, currentY);
    currentY += rowHeights[layer - 1] ?? 0;
    if (layer < maxLayer) {
      currentY += gapHeights.get(layer) ?? CHART_GAP_Y;
    }
  }
  const height = currentY + CHART_PAD_Y;

  const trackYByKey = new Map<string, number>();
  for (let layer = 1; layer < maxLayer; layer += 1) {
    const requests = tracksByGapSorted.get(layer) ?? [];
    if (requests.length === 0) continue;
    const gapTop =
      (yByLayer.get(layer) ?? CHART_PAD_Y) + (rowHeights[layer - 1] ?? 0);
    const gapHeight = gapHeights.get(layer) ?? CHART_GAP_Y;
    const usableHeight = gapHeight - CHART_TRACK_PAD * 2;
    requests.forEach((request, index) => {
      const y =
        requests.length <= 1
          ? gapTop + gapHeight / 2
          : gapTop +
            CHART_TRACK_PAD +
            (usableHeight * index) / (requests.length - 1);
      trackYByKey.set(request.key, y);
    });
  }

  const placements: ChartPlacement[] = positions.map((position) => {
    const layer = layerById.get(position.id) ?? 1;
    return {
      position,
      layer,
      x: xById.get(position.id) ?? CHART_PAD_X,
      y: yByLayer.get(layer) ?? CHART_PAD_Y,
      height: heightById.get(position.id) ?? CHART_CARD_BASE_HEIGHT,
    };
  });

  const placementById = new Map(
    placements.map((placement) => [placement.position.id, placement]),
  );

  const normalEdges: ChartEdge[] = [];

  for (const group of normalGroups) {
    for (const relation of group.children) {
      const from = placementById.get(relation.parent.id);
      const to = placementById.get(relation.child.id);
      if (!from || !to) continue;

      const parentCenterX = from.x + CHART_CARD_WIDTH / 2;
      const childCenterX = to.x + CHART_CARD_WIDTH / 2;
      const parentBottomY = from.y + from.height;
      const childTopY = to.y;
      const busY = group.trackKey
        ? trackYByKey.get(group.trackKey)
        : undefined;
      const points: Array<[number, number]> = [[parentCenterX, parentBottomY]];

      if (busY !== undefined) {
        points.push([parentCenterX, busY], [childCenterX, busY]);
      } else {
        const midY = parentBottomY + (childTopY - parentBottomY) / 2;
        points.push([parentCenterX, midY], [childCenterX, midY]);
      }
      points.push([childCenterX, childTopY]);

      normalEdges.push({
        from,
        to,
        skip: false,
        path: roundedPath(points),
      });
    }
  }

  for (const relation of fallbackRelations) {
    const from = placementById.get(relation.parent.id);
    const to = placementById.get(relation.child.id);
    if (!from || !to) continue;

    const parentCenterX = from.x + CHART_CARD_WIDTH / 2;
    const childCenterX = to.x + CHART_CARD_WIDTH / 2;
    const parentBottomY = from.y + from.height;
    const childTopY = to.y;
    const midY = parentBottomY + (childTopY - parentBottomY) / 2;
    normalEdges.push({
      from,
      to,
      skip: false,
      path: roundedPath([
        [parentCenterX, parentBottomY],
        [parentCenterX, midY],
        [childCenterX, midY],
        [childCenterX, childTopY],
      ]),
    });
  }

  const skipEdges: ChartEdge[] = [];
  for (const group of skipGroups) {
    const startY = group.startTrackKey
      ? trackYByKey.get(group.startTrackKey)
      : undefined;
    const endY = group.endTrackKey
      ? trackYByKey.get(group.endTrackKey)
      : undefined;

    for (const relation of group.children) {
      const from = placementById.get(relation.parent.id);
      const to = placementById.get(relation.child.id);
      if (!from || !to) continue;

      const parentCenterX = from.x + CHART_CARD_WIDTH / 2;
      const parentBottomY = from.y + from.height;
      const childCenterX = to.x + CHART_CARD_WIDTH / 2;
      const childTopY = to.y;
      const points: Array<[number, number]> = [[parentCenterX, parentBottomY]];

      if (startY !== undefined) {
        points.push([parentCenterX, startY], [group.laneX, startY]);
      }
      if (endY !== undefined) {
        points.push(
          [group.laneX, endY],
          [childCenterX, endY],
          [childCenterX, childTopY],
        );
      } else {
        points.push([group.laneX, childTopY], [childCenterX, childTopY]);
      }

      skipEdges.push({
        from,
        to,
        skip: true,
        path: roundedPath(points),
      });
    }
  }

  return {
    width,
    height,
    placements,
    edges: [...normalEdges, ...skipEdges],
  };
}
