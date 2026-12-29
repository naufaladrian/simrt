import { parsePage } from "@/lib/pagination";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { UrlModalReady } from "@/components/ui/url-modal-feedback";
import { can, getSessionPermissions } from "@/lib/permissions";
import { requireSession } from "@/lib/session";
import { getSessionGroupName } from "@/modules/auth/queries";
import { ResidentDialog } from "@/modules/warga/components/resident-dialog";
import { ResidentList } from "@/modules/warga/components/resident-list";
import { residentListHref } from "@/modules/warga/components/resident-list-links";
import { getResident, listResidents } from "@/modules/warga/queries";

export const metadata: Metadata = { title: "Warga" };

export default async function WargaPage({ searchParams }: PageProps<"/warga">) {
  const params = await searchParams;
  const session = await requireSession();
  const [permissions, groupName] = await Promise.all([
    getSessionPermissions(session),
    getSessionGroupName(session),
  ]);
  const page = parsePage(params.halaman);
  const status = params.status === "arsip" ? "archived" : "active";
  const search = typeof params.cari === "string" ? params.cari.trim() : "";

  if (!permissions || !can(permissions, "warga", "lihat")) {
    return (
      <div className="space-y-5">
        <PageHeader title="Data Warga" description={groupName} />
        <EmptyState title="Akses warga dibatasi" description="Anda tidak memiliki izin untuk melihat data warga." />
      </div>
    );
  }

  const canAdd = can(permissions, "warga", "tambah");
  const canEdit = can(permissions, "warga", "ubah");
  const canArchive = can(permissions, "warga", "arsip");
  const mode = params.aksi === "add" && canAdd ? "add"
    : params.aksi === "edit" && canEdit ? "edit"
    : params.aksi === "restore" && canArchive ? "restore"
    : params.aksi === "detail" ? "detail" : null;
  const [list, detail] = await Promise.all([
    listResidents({ status, search, page }),
    mode && mode !== "add" ? getResident({ id: params.id }) : null,
  ]);
  const closeHref = residentListHref(status, search, undefined, page);

  if (!list.ok) {
    return (
      <div className="space-y-5">
        <PageHeader title="Data Warga" description={groupName} />
        <p role="alert" className="rounded-md bg-danger-bg p-4 text-sm text-danger">{list.error}</p>
      </div>
    );
  }

  return (
    <>
      {typeof params.aksi === "string" ? <UrlModalReady /> : null}
      <ResidentList page={page} {...list.data} {...{ status, search, groupName, canAdd, canEdit, canArchive }} />
      {mode && (mode === "add" || detail?.ok && detail.data) && (
        <ResidentDialog
          key={`${mode}-${detail?.ok ? detail.data?.id : ""}`}
          initialMode={mode}
          resident={detail?.ok ? detail.data : null}
          {...{ groupName, closeHref, canEdit, canArchive }}
        />
      )}
      {mode && mode !== "add" && !(detail?.ok && detail.data) && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-danger">
            {detail && !detail.ok && detail.code !== "VALIDATION" ? detail.error : "Data warga tidak ditemukan."}
          </p>
          <Link href={closeHref} className={buttonClasses("secondary")}>Tutup pesan</Link>
        </div>
      )}
    </>
  );
}
