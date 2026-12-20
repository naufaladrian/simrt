import { cn } from "@/components/ui/cn";
import type {
  PublicStructureNode,
  PublicStructureSnapshot,
} from "../publication";
import type { StructurePosition } from "../types";
import {
  CHART_CARD_WIDTH,
  layoutChart,
} from "./structure-board";
import styles from "./structure-chart.module.css";

const PUBLIC_CHART_CARD_HEIGHT = 112;

function getInitials(name: string | null) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";

  const first = Array.from(parts[0])[0] ?? "";
  const last =
    parts.length > 1 ? (Array.from(parts[parts.length - 1])[0] ?? "") : "";

  return `${first}${last}`.toLocaleUpperCase("id") || "?";
}

function toChartPosition(
  node: PublicStructureNode,
  index: number,
): StructurePosition {
  const createdAt = new Date(index * 1000);
  return {
    id: node.id,
    periodId: "publik",
    name: node.name,
    parentId: node.parentId,
    residentId: node.holderName ? node.id : null,
    layer: node.layer,
    residentName: node.holderName,
    residentArchivedAt: null,
    residentArchiveReason: null,
    createdAt,
    updatedAt: createdAt,
    archivedAt: null,
    archiveReason: null,
  };
}

function HolderBadge({ name }: { name: string | null }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid h-10 w-10 shrink-0 place-items-center rounded-full text-xs font-bold",
        name
          ? "bg-brand-700 text-white"
          : "bg-neutral-100 text-neutral-500",
      )}
    >
      {getInitials(name)}
    </span>
  );
}

function PublicChartCard({
  node,
  x,
  y,
  height,
}: {
  node: PublicStructureNode;
  x: number;
  y: number;
  height: number;
}) {
  const holder = node.holderName ?? "Belum ditentukan";

  return (
    <div
      className="absolute flex flex-col items-center rounded-[1.2rem] border-2 border-brand-200 bg-neutral-50 px-3 py-2.5 text-center"
      style={{
        left: x,
        top: y,
        width: CHART_CARD_WIDTH,
        height,
      }}
    >
      <HolderBadge name={node.holderName} />
      <div className="mt-1 w-full min-w-0">
        <p
          title={node.name}
          className="truncate text-[11px] font-semibold uppercase tracking-wide text-brand-700"
        >
          {node.name}
        </p>
        <p
          title={holder}
          className="mt-0.5 truncate text-sm font-bold text-neutral-900"
        >
          {holder}
        </p>
      </div>
    </div>
  );
}

function PublicDesktopChart({ snapshot }: { snapshot: PublicStructureSnapshot }) {
  const positions = snapshot.positions.map(toChartPosition);
  const layers = new Map(
    snapshot.positions.map((node) => [node.id, node.layer]),
  );
  const byId = new Map(positions.map((position) => [position.id, position]));
  const nodeById = new Map(
    snapshot.positions.map((node) => [node.id, node]),
  );
  const layout = layoutChart(positions, layers, byId, {
    getCardHeight: () => PUBLIC_CHART_CARD_HEIGHT,
  });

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
        {layout.placements.map(({ position, x, y, height }) => {
          const node = nodeById.get(position.id);
          if (!node) return null;
          return (
            <PublicChartCard
              key={node.id}
              node={node}
              x={x}
              y={y}
              height={height}
            />
          );
        })}
      </div>
    </div>
  );
}

type TreeBranch = {
  node: PublicStructureNode;
  children: TreeBranch[];
};

function buildPublicTree(nodes: PublicStructureNode[]): TreeBranch[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const ordered = nodes
    .map((node, index) => ({ node, index }))
    .sort((a, b) => a.node.layer - b.node.layer || a.index - b.index)
    .map((entry) => entry.node);
  const childrenByParent = new Map<string, PublicStructureNode[]>();
  const roots: PublicStructureNode[] = [];

  for (const node of ordered) {
    const hasParent =
      node.parentId !== null &&
      node.parentId !== node.id &&
      byId.has(node.parentId);
    if (!hasParent) {
      roots.push(node);
      continue;
    }
    const children = childrenByParent.get(node.parentId as string) ?? [];
    children.push(node);
    childrenByParent.set(node.parentId as string, children);
  }

  const visited = new Set<string>();
  function toBranch(node: PublicStructureNode): TreeBranch {
    visited.add(node.id);
    const children = (childrenByParent.get(node.id) ?? [])
      .filter((child) => !visited.has(child.id))
      .map(toBranch);
    return { node, children };
  }

  const branches: TreeBranch[] = [];
  for (const root of roots) {
    if (!visited.has(root.id)) branches.push(toBranch(root));
  }
  for (const node of ordered) {
    if (!visited.has(node.id)) branches.push(toBranch(node));
  }
  return branches;
}

function PublicMobileTree({ snapshot }: { snapshot: PublicStructureSnapshot }) {
  const branches = buildPublicTree(snapshot.positions);

  function renderBranch(branch: TreeBranch, depth: number) {
    const { node, children } = branch;
    const holder = node.holderName ?? "Belum ditentukan";

    return (
      <li
        key={node.id}
        className={depth > 0 ? "border-l-2 border-brand-200 pl-3" : undefined}
      >
        <div className="rounded-[1.2rem] border-2 border-brand-200 bg-neutral-50 p-3">
          <div className="flex items-start gap-3">
            <HolderBadge name={node.holderName} />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-700 wrap-anywhere">
                {node.name}
              </p>
              <p className="mt-0.5 text-sm font-semibold text-neutral-900 wrap-anywhere">
                {holder}
              </p>
            </div>
          </div>
        </div>
        {children.length > 0 ? (
          <ul className="mt-2 space-y-2" aria-label={`Bawahan ${node.name}`}>
            {children.map((child) => renderBranch(child, depth + 1))}
          </ul>
        ) : null}
      </li>
    );
  }

  return (
    <ul className="space-y-2" aria-label="Daftar jabatan bertingkat">
      {branches.map((branch) => renderBranch(branch, 0))}
    </ul>
  );
}

export function PublicStructureSnapshotView({
  snapshot,
}: {
  snapshot: PublicStructureSnapshot;
}) {
  if (snapshot.positions.length === 0) {
    return (
        <p className="rounded-[1.5rem] border-2 border-dashed border-neutral-300 bg-neutral-50 p-4 text-sm text-neutral-600">
        Belum ada jabatan pada periode ini.
      </p>
    );
  }

  return (
    <>
      <div className="hidden md:block">
        <PublicDesktopChart snapshot={snapshot} />
      </div>
      <div className="md:hidden">
        <PublicMobileTree snapshot={snapshot} />
      </div>
    </>
  );
}
