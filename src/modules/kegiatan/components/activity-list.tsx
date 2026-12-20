"use client";

import Form from "next/form";
import Link from "next/link";

import {
  CalendarIcon,
  CheckCircleIcon,
  InboxIcon,
  InfoIcon,
} from "@/components/layout/icons";
import { PageHeader } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkPendingHint } from "@/components/ui/link-pending-hint";
import {
  NavigationFormStatus,
  NavigationSubmitButton,
} from "@/components/ui/navigation-submit-button";
import { PendingModalLink } from "@/components/ui/url-modal-feedback";
import {
  activityStatusFilterLabels,
  activityStatusLabels,
  getActivityStatus,
  type ActivityStatus,
} from "../labels";
import type { Activity, ActivityCounts } from "../queries";
import { formatActivitySchedule } from "../time";
import {
  activityStatusFilters,
  type ActivityStatusFilter,
} from "../validators";

type DialogMode =
  | "add"
  | "detail"
  | "edit"
  | "unpublish"
  | "archive"
  | "preview";

export function activityListHref(
  status: ActivityStatusFilter,
  search: string,
  dialog?: { mode: DialogMode; id?: string },
) {
  const query = new URLSearchParams();
  if (status !== "all") query.set("status", status);
  if (search) query.set("cari", search);
  if (dialog) query.set("aksi", dialog.mode);
  if (dialog?.id) query.set("id", dialog.id);
  return query.size ? `/kegiatan?${query}` : "/kegiatan";
}

const statusStyles: Record<ActivityStatus, string> = {
  draft: "bg-warning-bg text-warning",
  published: "bg-success-bg text-success",
  archived: "bg-neutral-200 text-neutral-700",
};

const statusIcons: Record<ActivityStatus, typeof InfoIcon> = {
  draft: InfoIcon,
  published: CheckCircleIcon,
  archived: InboxIcon,
};

function StatusBadge({ status }: { status: ActivityStatus }) {
  const Icon = statusIcons[status];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
        statusStyles[status],
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {activityStatusLabels[status]}
    </span>
  );
}

const emptyTitles: Record<ActivityStatusFilter, string> = {
  all: "Belum ada kegiatan",
  draft: "Belum ada draf kegiatan",
  published: "Belum ada kegiatan yang dipublikasikan",
  archived: "Belum ada kegiatan di arsip",
};

export function ActivityList({
  rows,
  counts,
  status,
  search,
  groupName,
  canAdd,
  canEdit,
  canPublish,
}: {
  rows: Activity[];
  counts: ActivityCounts;
  status: ActivityStatusFilter;
  search: string;
  groupName: string;
  canAdd: boolean;
  canEdit: boolean;
  canPublish: boolean;
}) {
  const addHref = activityListHref(status, search, { mode: "add" });

  function actionLink(
    activity: Activity,
    mode: DialogMode,
    label: string,
  ) {
    return (
      <PendingModalLink
        href={activityListHref(status, search, { mode, id: activity.id })}
        loadingTitle={
          mode === "detail" ? "Detail Kegiatan" :
          mode === "edit" ? "Ubah Kegiatan" :
          mode === "preview" ? "Pratinjau Pengumuman" : "Kegiatan"
        }
        closeHref={activityListHref(status, search)}
        className={cn(buttonClasses("secondary", "px-3"), "print:hidden")}
        aria-label={`${label} ${activity.title}`}
        prefetch={false}
        scroll={false}
      >
        {label}
      </PendingModalLink>
    );
  }

  return (
    <section className="space-y-5">
      <PageHeader
        title="Kegiatan"
        description={groupName}
        actions={
          canAdd && (
            <PendingModalLink
              href={addHref}
              loadingTitle="Buat Kegiatan"
              closeHref={activityListHref(status, search)}
              className={buttonClasses(
                "primary",
                "w-full sm:w-auto print:hidden",
              )}
              scroll={false}
            >
              Tambah Kegiatan
            </PendingModalLink>
          )
        }
      />

      <div className="flex flex-col gap-3 rounded-md border border-neutral-200 bg-white p-3 sm:flex-row sm:items-center print:hidden">
        <Form
          action="/kegiatan"
          className="flex min-w-0 flex-1 flex-wrap gap-2"
          scroll={false}
        >
          {status !== "all" && (
            <input name="status" type="hidden" value={status} />
          )}
          <label htmlFor="activity-search" className="sr-only">
            Cari judul kegiatan
          </label>
          <input
            key={search}
            id="activity-search"
            name="cari"
            type="search"
            defaultValue={search}
            placeholder="Cari judul kegiatan"
            className="min-h-11 w-full min-w-0 rounded-md border border-neutral-300 px-3 text-sm"
          />
          <NavigationSubmitButton pendingLabel="Mencari…">Cari</NavigationSubmitButton>
          <NavigationFormStatus label="Memuat daftar kegiatan…" />
        </Form>

        <nav
          aria-label="Status kegiatan"
          className="grid shrink-0 grid-cols-2 gap-1 rounded-md bg-neutral-100 p-1 sm:grid-cols-4"
        >
          {activityStatusFilters.map((tab) => (
            <Link
              key={tab}
              href={activityListHref(tab, search)}
              aria-current={status === tab ? "page" : undefined}
              className={cn(
                "grid min-h-11 place-items-center rounded-sm px-3 text-center text-xs font-semibold tabular-nums sm:text-sm",
                status === tab
                  ? "bg-white text-brand-700 shadow-sm"
                  : "text-neutral-600 hover:bg-neutral-200",
              )}
              scroll={false}
            >
              {activityStatusFilterLabels[tab]} ({counts[tab]})
              <LinkPendingHint label="Memuat daftar kegiatan…" />
            </Link>
          ))}
        </nav>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={<CalendarIcon className="h-6 w-6" />}
          title={search ? "Kegiatan tidak ditemukan" : emptyTitles[status]}
          description={
            search
              ? "Coba kata kunci judul lain."
              : status === "all"
                ? "Buat kegiatan baru untuk menginformasikan agenda warga."
                : undefined
          }
          action={
            canAdd &&
            !search && (
              <PendingModalLink
                href={addHref}
                loadingTitle="Buat Kegiatan"
                closeHref={activityListHref(status, search)}
                className={buttonClasses("secondary", "print:hidden")}
                scroll={false}
              >
                Tambah Kegiatan Pertama
              </PendingModalLink>
            )
          }
        />
      ) : (
        <ul
          className="grid items-start gap-4 md:grid-cols-2"
          aria-label={`Daftar kegiatan ${activityStatusFilterLabels[status].toLowerCase()}`}
        >
          {rows.map((activity) => {
            const activityStatus = getActivityStatus(activity);
            const canEditActivity =
              canEdit &&
              activityStatus !== "archived" &&
              (activityStatus !== "published" || canPublish);

            return (
              <li key={activity.id}>
                <article className="flex h-full flex-col rounded-lg border border-neutral-200 bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusBadge status={activityStatus} />
                    <span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800">
                      {groupName}
                    </span>
                  </div>

                  <h2 className="mt-3 text-lg font-bold text-neutral-900 wrap-anywhere">
                    {activity.title}
                  </h2>
                  <p className="mt-1 text-sm font-semibold text-neutral-800">
                    {formatActivitySchedule(
                      activity.startsAt,
                      activity.endsAt,
                    )}
                  </p>
                  <p className="mt-1 text-sm text-neutral-600 wrap-anywhere">
                    Lokasi: {activity.location}
                  </p>
                  <p className="mt-2 line-clamp-3 text-sm leading-6 text-neutral-600 wrap-anywhere">
                    {activity.description}
                  </p>

                  <div className="mt-auto flex flex-wrap gap-2 border-t border-neutral-200 pt-4 print:hidden">
                    {actionLink(activity, "detail", "Detail")}
                    {actionLink(activity, "preview", "Pratinjau")}
                    {canEditActivity && actionLink(activity, "edit", "Ubah")}
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
