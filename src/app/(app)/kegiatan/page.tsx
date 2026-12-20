import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { UrlModalReady } from "@/components/ui/url-modal-feedback";
import { can, getSessionPermissions } from "@/lib/permissions";
import { requireSession } from "@/lib/session";
import {
  getSessionGroupIdentity,
  getSessionOrganizationIdentity,
} from "@/modules/auth/queries";
import { ActivityDialog } from "@/modules/kegiatan/components/activity-dialog";
import { ActivityList } from "@/modules/kegiatan/components/activity-list";
import { activityListHref } from "@/modules/kegiatan/components/activity-list-links";
import { groupOriginLabels } from "@/modules/kegiatan/labels";
import { getActivity, listActivities } from "@/modules/kegiatan/queries";
import {
  activityStatusFilters,
  type ActivityStatusFilter,
} from "@/modules/kegiatan/validators";

export const metadata: Metadata = { title: "Kegiatan" };

function parseStatus(value: unknown): ActivityStatusFilter {
  return typeof value === "string" &&
    (activityStatusFilters as readonly string[]).includes(value)
    ? (value as ActivityStatusFilter)
    : "all";
}

export default async function KegiatanPage({
  searchParams,
}: PageProps<"/kegiatan">) {
  const params = await searchParams;
  const session = await requireSession();
  const [permissions, group, organization] = await Promise.all([
    getSessionPermissions(session),
    getSessionGroupIdentity(session),
    getSessionOrganizationIdentity(session),
  ]);
  const groupName = group?.name ?? "";
  const groupLabel = group ? groupOriginLabels[group.type] : groupName;
  const status = parseStatus(params.status);
  const search = typeof params.cari === "string" ? params.cari.trim() : "";

  if (!permissions || !can(permissions, "kegiatan", "lihat")) {
    return (
      <div className="space-y-5">
        <PageHeader title="Kegiatan" description={groupName} />
        <EmptyState
          title="Akses kegiatan dibatasi"
          description="Anda tidak memiliki izin untuk melihat kegiatan."
        />
      </div>
    );
  }

  const canAdd = can(permissions, "kegiatan", "tambah");
  const canEdit = can(permissions, "kegiatan", "ubah");
  const canArchive = can(permissions, "kegiatan", "arsip");
  const canPublish = can(permissions, "kegiatan", "publikasi");

  const mode =
    params.aksi === "add" && canAdd
      ? "add"
      : params.aksi === "edit" && canEdit
        ? "edit"
        : params.aksi === "unpublish" && canPublish
          ? "unpublish"
          : params.aksi === "archive" && canArchive
            ? "archive"
            : params.aksi === "detail"
              ? "detail"
              : params.aksi === "preview"
                ? "preview"
                : null;

  const [list, detail] = await Promise.all([
    listActivities({ status, search }),
    mode && mode !== "add" ? getActivity({ id: params.id }) : null,
  ]);
  const closeHref = activityListHref(status, search);

  if (!list.ok) {
    return (
      <div className="space-y-5">
        <PageHeader title="Kegiatan" description={groupName} />
        <p role="alert" className="rounded-md bg-danger-bg p-4 text-sm text-danger">
          {list.error}
        </p>
      </div>
    );
  }

  const activity = detail?.ok ? detail.data : null;
  const dialogAllowed =
    mode === "add" ||
    (mode != null &&
      activity != null &&
      (mode === "detail" ||
        mode === "preview" ||
        (mode === "edit" &&
          !activity.archivedAt &&
          (!activity.publishedAt || canPublish)) ||
        (mode === "unpublish" &&
          !activity.archivedAt &&
          activity.publishedAt != null) ||
        (mode === "archive" && !activity.archivedAt)));

  return (
    <>
      {typeof params.aksi === "string" ? <UrlModalReady /> : null}
      <ActivityList
        {...list.data}
        {...{
          status,
          search,
          groupName,
          canAdd,
          canEdit,
          canPublish,
        }}
      />
      {mode && dialogAllowed && (
        <ActivityDialog
          key={`${mode}-${activity?.id ?? ""}`}
          initialMode={mode}
          activity={activity}
          {...{
            groupName,
            groupLabel,
            organization,
            closeHref,
            canEdit,
            canArchive,
            canPublish,
          }}
        />
      )}
      {mode && !dialogAllowed && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-danger">
            {detail && !detail.ok && detail.code !== "VALIDATION"
              ? detail.error
              : "Kegiatan tidak ditemukan atau tidak dapat diakses."}
          </p>
          <Link href={closeHref} className={buttonClasses("secondary")}>
            Tutup pesan
          </Link>
        </div>
      )}
    </>
  );
}
