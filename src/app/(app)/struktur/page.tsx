import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { UrlModalReady } from "@/components/ui/url-modal-feedback";
import { can, getSessionPermissions } from "@/lib/permissions";
import { requireSession } from "@/lib/session";
import { getSessionGroupIdentity } from "@/modules/auth/queries";
import { StructureBoard } from "@/modules/struktur/components/structure-board";
import { StructureDialog } from "@/modules/struktur/components/structure-dialog";
import { PublicationActions } from "@/modules/struktur/components/publication-actions";
import { PublicStructureSnapshotView } from "@/modules/struktur/components/public-structure-chart";
import { buildPublicStructureSnapshot } from "@/modules/struktur/publication";
import { getStructureOverview } from "@/modules/struktur/queries";
import {
  structureHref,
  type StructureDialogMode,
} from "@/modules/struktur/structure-href";

export const metadata: Metadata = { title: "Struktur Organisasi" };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isDialogMode(value: unknown): value is StructureDialogMode {
  return (
    value === "add-period" ||
    value === "edit-period" ||
    value === "add-position" ||
    value === "edit-position" ||
    value === "assign-holder" ||
    value === "archive-position"
  );
}

export default async function StrukturPage({
  searchParams,
}: PageProps<"/struktur">) {
  const params = await searchParams;
  const session = await requireSession();
  const [permissions, group] = await Promise.all([
    getSessionPermissions(session),
    getSessionGroupIdentity(session),
  ]);
  const groupName = group?.name ?? "";

  if (!permissions || !can(permissions, "struktur", "lihat")) {
    return (
      <div className="space-y-5">
        <PageHeader title="Struktur Organisasi" description={groupName} />
        <EmptyState
          title="Akses struktur dibatasi"
          description="Anda tidak memiliki izin untuk melihat struktur pengurus."
        />
      </div>
    );
  }

  const canAdd = can(permissions, "struktur", "tambah");
  const canEdit = can(permissions, "struktur", "ubah");
  const canArchive = can(permissions, "struktur", "arsip");
  const canPublish = can(permissions, "struktur", "publikasi");

  const periodParam =
    typeof params.periode === "string" && UUID_PATTERN.test(params.periode)
      ? params.periode
      : undefined;

  const overview = await getStructureOverview(
    periodParam ? { periodId: periodParam } : {},
  );

  if (!overview.ok) {
    return (
      <div className="space-y-5">
        <PageHeader title="Struktur Organisasi" description={groupName} />
        <p
          role="alert"
          className="rounded-md border border-danger/20 bg-danger-bg p-4 text-sm text-danger"
        >
          {overview.error}
        </p>
        <Link href="/struktur" className={buttonClasses("secondary")}>
          Kembali ke struktur terkini
        </Link>
      </div>
    );
  }

  const data = overview.data;
  const requestedMode = isDialogMode(params.aksi) ? params.aksi : null;
  const mode: StructureDialogMode | null =
    requestedMode === "add-period" && canAdd
      ? "add-period"
      : requestedMode === "edit-period" && canEdit && data.selectedPeriod
        ? "edit-period"
        : requestedMode === "add-position" && canAdd && data.selectedPeriod
          ? "add-position"
          : requestedMode === "edit-position" && canEdit
            ? "edit-position"
            : requestedMode === "assign-holder" && canEdit
              ? "assign-holder"
              : requestedMode === "archive-position" && canArchive
                ? "archive-position"
                : null;

  const requestedId = typeof params.id === "string" ? params.id : "";
  const needsPosition =
    mode === "edit-position" ||
    mode === "assign-holder" ||
    mode === "archive-position";
  const dialogPosition =
    needsPosition && requestedId
      ? (data.positions.find((position) => position.id === requestedId) ?? null)
      : null;
  const dialogAllowed =
    mode === "add-period" ||
    mode === "edit-period" ||
    mode === "add-position" ||
    (needsPosition && dialogPosition !== null);

  const closeHref = structureHref(data.selectedPeriod?.id);
  const previewSnapshot = data.selectedPeriod
    ? buildPublicStructureSnapshot(data.selectedPeriod, data.positions)
    : null;
  return (
    <>
      {typeof params.aksi === "string" ? <UrlModalReady /> : null}
      <StructureBoard
        periods={data.periods}
        selectedPeriod={data.selectedPeriod}
        positions={data.positions}
        archivedPositions={data.archivedPositions}
        groupName={groupName}
        canAdd={canAdd}
        canEdit={canEdit}
        canArchive={canArchive}
        publicationAction={
          data.selectedPeriod && previewSnapshot && canPublish ? (
            <PublicationActions
              selectedPeriod={{
                id: data.selectedPeriod.id,
                name: data.selectedPeriod.name,
              }}
              publication={
                data.publication
                  ? {
                      periodId: data.publication.periodId,
                      periodName: data.publication.snapshot.period.name,
                    }
                  : null
              }
              canPublish={canPublish}
              preview={<PublicStructureSnapshotView snapshot={previewSnapshot} />}
            />
          ) : undefined
        }
      />
      {mode && dialogAllowed ? (
        <StructureDialog
          key={`${mode}-${dialogPosition?.id ?? data.selectedPeriod?.id ?? ""}`}
          initialMode={mode}
          period={mode === "add-period" ? null : data.selectedPeriod}
          position={dialogPosition}
          positions={data.positions}
          activeResidents={data.activeResidents}
          groupName={groupName}
          closeHref={closeHref}
        />
      ) : null}
      {mode && !dialogAllowed ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-danger">
            Jabatan tidak ditemukan atau tidak dapat diakses.
          </p>
          <Link href={closeHref} className={buttonClasses("secondary")}>
            Tutup pesan
          </Link>
        </div>
      ) : null}
    </>
  );
}
