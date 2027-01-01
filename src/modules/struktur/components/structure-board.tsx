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
import { CHART_CARD_WIDTH, isSkippingLayer, layoutChart } from "../chart-layout";
import {
  buildPositionHierarchy,
  type PositionHierarchy,
} from "../hierarchy";
import {
  computeEffectiveLayers,
  getEffectiveLayer,
} from "../layers";
import {
  getPeriodStatus,
  periodStatusLabels,
  todayIsoDate,
  type PeriodStatus,
} from "../period";
import { comparePositionOrder, hasArchivedHolder } from "../position";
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

function holderLabel(position: StructurePosition) {
  if (position.residentId && position.residentName) {
    return position.residentName;
  }
  return "Belum ditentukan";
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
