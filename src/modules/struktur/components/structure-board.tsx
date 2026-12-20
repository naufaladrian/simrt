import type { ReactNode } from "react";

import {
  CalendarIcon,
  CheckCircleIcon,
  HierarchyIcon,
  InboxIcon,
  InfoIcon,
} from "@/components/layout/icons";
import { PageHeader } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/empty-state";
import { PendingModalLink } from "@/components/ui/url-modal-feedback";
import { formatDateShort, formatDateTime } from "@/lib/format";
import {
  buildPositionHierarchy,
  type PositionHierarchy,
} from "../hierarchy";
import {
  computeEffectiveLayers,
  getEffectiveLayer,
  getMaxEffectiveLayer,
} from "../layers";
import {
  getPeriodStatus,
  periodStatusLabels,
  todayIsoDate,
  type PeriodStatus,
} from "../period";
import { structureHref } from "../structure-href";
import type { StructurePeriod, StructurePosition } from "../types";
import { PeriodSelect } from "./period-select";
import styles from "./structure-chart.module.css";

export type { StructureDialogMode } from "../structure-href";
export { structureHref } from "../structure-href";

const statusStyles: Record<PeriodStatus, string> = {
  active: "bg-success-bg text-success",
  upcoming: "bg-info-bg text-info",
  ended: "bg-neutral-200 text-neutral-700",
};

const statusIcons: Record<PeriodStatus, typeof InfoIcon> = {
  active: CheckCircleIcon,
  upcoming: InfoIcon,
  ended: InboxIcon,
};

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

function PeriodStatusBadge({ status }: { status: PeriodStatus }) {
  const Icon = statusIcons[status];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
        statusStyles[status],
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {periodStatusLabels[status]}
    </span>
  );
}

function getInitials(name: string | null) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";

  const first = Array.from(parts[0])[0] ?? "";
  const last =
    parts.length > 1 ? (Array.from(parts[parts.length - 1])[0] ?? "") : "";

  return `${first}${last}`.toLocaleUpperCase("id") || "?";
}

function hasArchivedHolder(position: StructurePosition) {
  return position.residentId !== null && position.residentArchivedAt !== null;
}

function holderLabel(position: StructurePosition) {
  if (position.residentId && position.residentName) {
    return position.residentName;
  }
  return "Belum ditentukan";
}

function comparePositionOrder(a: StructurePosition, b: StructurePosition) {
  const timeDiff = a.createdAt.getTime() - b.createdAt.getTime();
  if (timeDiff !== 0) return timeDiff;
  return a.id.localeCompare(b.id);
}

function HolderAvatar({ position }: { position: StructurePosition }) {
  const holderName =
    position.residentId && position.residentName ? position.residentName : null;

  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid h-10 w-10 shrink-0 place-items-center rounded-full text-xs font-bold",
        holderName
          ? "bg-brand-700 text-white"
          : "bg-neutral-100 text-neutral-500",
      )}
    >
      {getInitials(holderName)}
    </span>
  );
}

function isSkippingLayer(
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

function ChartCard({
  position,
  layer,
  x,
  y,
  height,
  skipParentName,
  periodId,
  canEdit,
}: {
  position: StructurePosition;
  layer: number;
  x: number;
  y: number;
  height: number;
  skipParentName: string | null;
  periodId: string;
  canEdit: boolean;
}) {
  const archived = hasArchivedHolder(position);
  const holder = holderLabel(position);

  const body = (
    <>
      <HolderAvatar position={position} />
      <div className="mt-1 w-full min-w-0">
        <p
          title={position.name}
          className="truncate text-[11px] font-semibold uppercase tracking-wide text-brand-700"
        >
          {position.name}
        </p>
        <p
          title={holder}
          className="mt-0.5 truncate text-sm font-bold text-neutral-900"
        >
          {holder}
        </p>
        {archived ? (
          <span className="mt-1 inline-flex items-center rounded-full bg-neutral-200 px-2 py-0.5 text-[10px] font-semibold text-neutral-700">
            Warga diarsipkan
          </span>
        ) : null}
      </div>
      <div className="mt-auto flex w-full flex-col items-center gap-1 pt-1.5">
        <span className="inline-flex rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold text-neutral-600">
          Layer {layer}
        </span>
        {skipParentName ? (
          <p
            title={`Langsung ke ${skipParentName}`}
            className="w-full truncate text-[10px] font-semibold text-brand-700"
          >
            Langsung ke {skipParentName}
          </p>
        ) : null}
        {canEdit ? (
          <span className="text-[11px] font-semibold text-brand-700">Ubah</span>
        ) : null}
      </div>
    </>
  );

  const className =
    "absolute flex flex-col items-center rounded-md border-2 border-brand-200 bg-white px-3 py-2.5 text-center shadow-sm";
  const style = {
    left: x,
    top: y,
    width: CHART_CARD_WIDTH,
    height,
  };

  if (!canEdit) {
    return (
      <div className={className} style={style}>
        {body}
      </div>
    );
  }

  return (
    <PendingModalLink
      href={structureHref(periodId, {
        mode: "edit-position",
        id: position.id,
      })}
      aria-label={`Ubah jabatan ${position.name}`}
      loadingTitle="Ubah Jabatan"
      closeHref={structureHref(periodId)}
      prefetch={false}
      scroll={false}
      style={style}
      className={cn(
        className,
        "transition-colors hover:border-brand-500 hover:shadow-md print:hidden",
      )}
    >
      {body}
    </PendingModalLink>
  );
}

function DesktopChart({
  positions,
  layers,
  hierarchy,
  periodId,
  canEdit,
}: {
  positions: StructurePosition[];
  layers: ReadonlyMap<string, number>;
  hierarchy: PositionHierarchy;
  periodId: string;
  canEdit: boolean;
}) {
  const layout = layoutChart(positions, layers, hierarchy.byId);

  return (
    <div className={styles.chart}>
      <div
        className={styles.canvas}
        style={{ width: layout.width, height: layout.height }}
      >
        <svg
          className={styles.links}
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          aria-hidden="true"
        >
          {layout.edges.map((edge) => (
            <path
              key={`${edge.from.position.id}-${edge.to.position.id}`}
              d={edge.path}
              className={edge.skip ? styles.linkSkip : styles.link}
            />
          ))}
        </svg>
        {layout.placements.map(({ position, layer, x, y, height }) => {
          const parent = position.parentId
            ? hierarchy.byId.get(position.parentId)
            : undefined;
          const skip = isSkippingLayer(
            position,
            layer,
            layers,
            hierarchy.byId,
          );

          return (
            <ChartCard
              key={position.id}
              position={position}
              layer={layer}
              x={x}
              y={y}
              height={height}
              skipParentName={skip && parent ? parent.name : null}
              periodId={periodId}
              canEdit={canEdit}
            />
          );
        })}
      </div>
    </div>
  );
}

const archiveLinkClass =
  "inline-flex min-h-11 items-center justify-center rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold text-danger hover:bg-danger-bg print:hidden";

function PositionActions({
  position,
  periodId,
  canEdit,
  canArchive,
}: {
  position: StructurePosition;
  periodId: string;
  canEdit: boolean;
  canArchive: boolean;
}) {
  if (!canEdit && !canArchive) return null;

  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      {canEdit ? (
        <>
          <PendingModalLink
            href={structureHref(periodId, {
              mode: "edit-position",
              id: position.id,
            })}
            className={buttonClasses("secondary", "px-3")}
            aria-label={`Ubah jabatan ${position.name}`}
            loadingTitle="Ubah Jabatan"
            closeHref={structureHref(periodId)}
            prefetch={false}
            scroll={false}
          >
            Ubah
          </PendingModalLink>
          <PendingModalLink
            href={structureHref(periodId, {
              mode: "assign-holder",
              id: position.id,
            })}
            className={buttonClasses("secondary", "px-3")}
            aria-label={`Pilih pemegang jabatan ${position.name}`}
            loadingTitle="Pilih Pemegang Jabatan"
            closeHref={structureHref(periodId)}
            prefetch={false}
            scroll={false}
          >
            Pilih Pemegang
          </PendingModalLink>
        </>
      ) : null}
      {canArchive ? (
        <PendingModalLink
          href={structureHref(periodId, {
            mode: "archive-position",
            id: position.id,
          })}
          className={archiveLinkClass}
          aria-label={`Arsipkan jabatan ${position.name}`}
          loadingTitle="Arsipkan Jabatan"
          closeHref={structureHref(periodId)}
          prefetch={false}
          scroll={false}
        >
          Arsipkan
        </PendingModalLink>
      ) : null}
    </div>
  );
}

function MobileTree({
  positions,
  childrenByParent,
  byId,
  layers,
  periodId,
  canEdit,
  canArchive,
}: {
  positions: StructurePosition[];
  childrenByParent: Map<string, StructurePosition[]>;
  byId: ReadonlyMap<string, StructurePosition>;
  layers: ReadonlyMap<string, number>;
  periodId: string;
  canEdit: boolean;
  canArchive: boolean;
}) {
  function renderNode(position: StructurePosition, depth: number) {
    const children = childrenByParent.get(position.id) ?? [];
    const archived = hasArchivedHolder(position);
    const layer = getEffectiveLayer(layers, position.id);
    const parent = position.parentId ? byId.get(position.parentId) : undefined;
    const skip =
      parent !== undefined &&
      layer > getEffectiveLayer(layers, parent.id) + 1;

    return (
      <li
        key={position.id}
        className={depth > 0 ? "border-l-2 border-brand-200 pl-3" : undefined}
      >
        <div className="rounded-md border border-neutral-200 bg-white p-3">
          <div className="flex items-start gap-3">
            <HolderAvatar position={position} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-700 wrap-anywhere">
                  {position.name}
                </p>
                <span className="inline-flex rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-semibold text-brand-700">
                  Layer {layer}
                </span>
              </div>
              <p className="mt-0.5 text-sm font-semibold text-neutral-900 wrap-anywhere">
                {holderLabel(position)}
              </p>
              {parent ? (
                <p
                  className={cn(
                    "mt-1 text-xs wrap-anywhere",
                    skip
                      ? "font-semibold text-brand-700"
                      : "text-neutral-600",
                  )}
                >
                  {skip
                    ? `Langsung ke ${parent.name}`
                    : `Atasan: ${parent.name}`}
                </p>
              ) : null}
              {archived ? (
                <>
                  <span className="mt-1 inline-flex rounded-full bg-neutral-200 px-2 py-0.5 text-[11px] font-semibold text-neutral-700">
                    Warga diarsipkan
                  </span>
                  <p className="mt-1 text-xs text-neutral-600">
                    Penugasan historis tetap disimpan. Pilih warga aktif lain
                    untuk mengganti atau lepaskan pemegang.
                  </p>
                </>
              ) : null}
            </div>
          </div>
          <div className="mt-3">
            <PositionActions
              position={position}
              periodId={periodId}
              canEdit={canEdit}
              canArchive={canArchive}
            />
          </div>
        </div>
        {children.length > 0 ? (
          <ul className="mt-2 space-y-2" aria-label={`Bawahan ${position.name}`}>
            {children.map((child) => renderNode(child, depth + 1))}
          </ul>
        ) : null}
      </li>
    );
  }

  return (
    <ul className="space-y-2" aria-label="Daftar jabatan bertingkat">
      {positions.map((position) => renderNode(position, 0))}
    </ul>
  );
}

export function StructureBoard({
  periods,
  selectedPeriod,
  positions,
  archivedPositions,
  groupName,
  canAdd,
  canEdit,
  canArchive,
  publicationAction,
}: {
  periods: StructurePeriod[];
  selectedPeriod: StructurePeriod | null;
  positions: StructurePosition[];
  archivedPositions: StructurePosition[];
  groupName: string;
  canAdd: boolean;
  canEdit: boolean;
  canArchive: boolean;
  publicationAction?: ReactNode;
}) {
  const hierarchy = buildPositionHierarchy(positions);
  const effectiveLayers = computeEffectiveLayers(positions);
  const listPositions = [...positions].sort((a, b) => {
    const layerDiff =
      getEffectiveLayer(effectiveLayers, a.id) -
      getEffectiveLayer(effectiveLayers, b.id);
    if (layerDiff !== 0) return layerDiff;
    return comparePositionOrder(a, b);
  });
  const periodStatus = selectedPeriod
    ? getPeriodStatus(
        selectedPeriod.startDate,
        selectedPeriod.endDate,
        todayIsoDate(),
      )
    : null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Struktur Organisasi"
        description={
          groupName
            ? `Kelola bagan, periode, dan jabatan ${groupName}.`
            : "Kelola bagan, periode, dan jabatan pengurus."
        }
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            {canAdd ? (
              <PendingModalLink
                href={structureHref(selectedPeriod?.id, {
                  mode: "add-period",
                })}
                className={buttonClasses("secondary", "w-full sm:w-auto")}
                prefetch={false}
                scroll={false}
                loadingTitle="Buat Periode"
                closeHref={structureHref(selectedPeriod?.id)}
              >
                Periode Baru
              </PendingModalLink>
            ) : null}
            {canAdd && selectedPeriod ? (
              <PendingModalLink
                href={structureHref(selectedPeriod.id, {
                  mode: "add-position",
                })}
                className={buttonClasses("primary", "w-full sm:w-auto")}
                prefetch={false}
                scroll={false}
                loadingTitle="Tambah Jabatan"
                closeHref={structureHref(selectedPeriod.id)}
              >
                Tambah Jabatan
              </PendingModalLink>
            ) : null}
          </div>
        }
      />

      {!selectedPeriod ? (
        <EmptyState
          icon={<CalendarIcon className="h-6 w-6" />}
          title="Belum ada periode kepengurusan"
          description={
            groupName
              ? `Buat periode pertama untuk mulai menyusun struktur ${groupName}.`
              : "Buat periode pertama untuk mulai menyusun struktur pengurus."
          }
          action={
            canAdd ? (
              <PendingModalLink
                href={structureHref(null, { mode: "add-period" })}
                className={buttonClasses("secondary")}
                prefetch={false}
                scroll={false}
                loadingTitle="Buat Periode"
                closeHref={structureHref()}
              >
                Buat Periode Pertama
              </PendingModalLink>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="flex flex-col gap-3 rounded-md border border-neutral-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4 print:hidden">
            <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center">
              <span className="inline-flex shrink-0 items-center self-start rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800 sm:self-auto">
                {groupName || "Kelompok"}
              </span>
              <PeriodSelect periods={periods} selectedId={selectedPeriod.id} />
              {periodStatus ? <PeriodStatusBadge status={periodStatus} /> : null}
            </div>
            {canEdit ? (
              <PendingModalLink
                href={structureHref(selectedPeriod.id, {
                  mode: "edit-period",
                })}
                className={buttonClasses("secondary", "w-full sm:w-auto")}
                prefetch={false}
                scroll={false}
                loadingTitle="Ubah Periode"
                closeHref={structureHref(selectedPeriod.id)}
              >
                Ubah Periode
              </PendingModalLink>
            ) : null}
          </div>

          {publicationAction ? (
            <div className="flex print:hidden">{publicationAction}</div>
          ) : null}

          <section
            aria-labelledby="bagan-pengurus-heading"
            className="rounded-md border border-neutral-200 bg-neutral-100/70 p-4 sm:p-5"
          >
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                  Bagan Pengurus
                </p>
                <h2
                  id="bagan-pengurus-heading"
                  className="text-base font-bold text-neutral-900"
                >
                  {groupName || "Pengurus"} · {selectedPeriod.name}
                </h2>
                <p className="mt-1 text-xs text-neutral-600">
                  {formatDateShort(selectedPeriod.startDate)} –{" "}
                  {formatDateShort(selectedPeriod.endDate)}
                </p>
              </div>
              <span className="text-xs text-neutral-600">
                Bagan ini terpisah dari kelompok lain.
              </span>
            </div>

            {positions.length === 0 ? (
              <EmptyState
                icon={<HierarchyIcon className="h-6 w-6" />}
                title="Belum ada jabatan"
                description="Tambahkan jabatan pertama untuk mulai menyusun bagan periode ini."
                action={
                  canAdd ? (
                    <PendingModalLink
                      href={structureHref(selectedPeriod.id, {
                        mode: "add-position",
                      })}
                      className={buttonClasses("secondary")}
                      prefetch={false}
                      scroll={false}
                      loadingTitle="Tambah Jabatan"
                      closeHref={structureHref(selectedPeriod.id)}
                    >
                      Tambah Jabatan Pertama
                    </PendingModalLink>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="hidden md:block">
                  <DesktopChart
                    positions={positions}
                    layers={effectiveLayers}
                    hierarchy={hierarchy}
                    periodId={selectedPeriod.id}
                    canEdit={canEdit}
                  />
                </div>
                <div className="md:hidden">
                  <MobileTree
                    positions={hierarchy.roots}
                    childrenByParent={hierarchy.childrenByParent}
                    byId={hierarchy.byId}
                    layers={effectiveLayers}
                    periodId={selectedPeriod.id}
                    canEdit={canEdit}
                    canArchive={canArchive}
                  />
                </div>
              </>
            )}
          </section>

          {positions.length > 0 ? (
            <section
              aria-labelledby="daftar-jabatan-heading"
              className="hidden rounded-md border border-neutral-200 bg-white p-4 sm:p-5 md:block"
            >
              <h2
                id="daftar-jabatan-heading"
                className="text-lg font-bold text-neutral-900"
              >
                Daftar Jabatan &amp; Pemegang
              </h2>
              <p className="mt-1 text-sm text-neutral-600">
                {groupName || "Kelompok"} · {selectedPeriod.name}
              </p>
              <div className="mt-3 divide-y divide-neutral-200">
                {listPositions.map((position) => {
                  const parent = position.parentId
                    ? hierarchy.byId.get(position.parentId)
                    : undefined;
                  const archived = hasArchivedHolder(position);
                  const layer = getEffectiveLayer(effectiveLayers, position.id);
                  const skip =
                    parent !== undefined &&
                    layer > getEffectiveLayer(effectiveLayers, parent.id) + 1;

                  return (
                    <div
                      key={position.id}
                      className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-neutral-900 wrap-anywhere">
                            {position.name}
                          </p>
                          <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
                            Layer {layer}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-neutral-600">
                          Atasan:{" "}
                          <span className="font-semibold text-neutral-800">
                            {parent ? parent.name : "Pimpinan Tertinggi"}
                          </span>
                        </p>
                        {skip && parent ? (
                          <p className="mt-1 text-xs font-semibold text-brand-700">
                            Langsung ke {parent.name}
                          </p>
                        ) : null}
                        <p className="mt-1 text-sm text-neutral-700 wrap-anywhere">
                          Pemegang:{" "}
                          <strong className="text-neutral-900">
                            {holderLabel(position)}
                          </strong>
                        </p>
                        {archived ? (
                          <p className="mt-1 text-xs text-neutral-600">
                            Warga ini sudah diarsipkan. Penugasan historis tetap
                            disimpan, pilih warga aktif lain untuk mengganti
                            atau lepaskan pemegang.
                          </p>
                        ) : null}
                      </div>

                      <PositionActions
                        position={position}
                        periodId={selectedPeriod.id}
                        canEdit={canEdit}
                        canArchive={canArchive}
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          {archivedPositions.length > 0 ? (
            <details className="rounded-md border border-neutral-200 bg-white p-4 sm:p-5">
              <summary className="min-h-11 cursor-pointer flex items-center text-sm font-semibold text-neutral-800">
                Jabatan diarsipkan ({archivedPositions.length})
              </summary>
              <ul className="mt-3 divide-y divide-neutral-200">
                {archivedPositions.map((position) => (
                  <li
                    key={position.id}
                    className="flex flex-col gap-1 py-3 text-sm"
                  >
                    <p className="font-semibold text-neutral-900 wrap-anywhere">
                      {position.name}
                    </p>
                    <p className="text-neutral-700 wrap-anywhere">
                      Pemegang: {holderLabel(position)}
                    </p>
                    <p className="text-xs text-neutral-600 wrap-anywhere">
                      Alasan: {position.archiveReason ?? "—"}
                      {position.archivedAt
                        ? ` · ${formatDateTime(position.archivedAt)}`
                        : ""}
                    </p>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}
    </div>
  );
}
