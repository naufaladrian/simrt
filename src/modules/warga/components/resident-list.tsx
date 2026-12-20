"use client";

import Form from "next/form";
import Link from "next/link";

import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkPendingHint } from "@/components/ui/link-pending-hint";
import {
  NavigationFormStatus,
  NavigationSubmitButton,
} from "@/components/ui/navigation-submit-button";
import { PendingModalLink } from "@/components/ui/url-modal-feedback";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { UsersIcon } from "@/components/layout/icons";
import { PageHeader } from "@/components/layout/page-header";
import type { Resident } from "../queries";

type Status = "active" | "archived";

const statusLabels = { active: "Aktif", archived: "Arsip" };

export function residentListHref(
  status: Status,
  search: string,
  dialog?: { mode: "add" | "detail" | "edit" | "restore"; id?: string },
) {
  const query = new URLSearchParams();
  if (status === "archived") query.set("status", "arsip");
  if (search) query.set("cari", search);
  if (dialog) query.set("aksi", dialog.mode);
  if (dialog?.id) query.set("id", dialog.id);
  return query.size ? `/warga?${query}` : "/warga";
}

function Initials({ name }: { name: string }) {
  const initials = name.split(/\s+/).slice(0, 2)
    .map((part) => Array.from(part)[0]).join("").toLocaleUpperCase("id");
  return (
    <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-100 text-xs font-bold text-brand-900">
      {initials}
    </span>
  );
}

export function ResidentList({
  rows,
  counts,
  status,
  search,
  groupName,
  canAdd,
  canEdit,
  canArchive,
}: {
  rows: Resident[];
  counts: Record<Status, number>;
  status: Status;
  search: string;
  groupName: string;
  canAdd: boolean;
  canEdit: boolean;
  canArchive: boolean;
}) {
  const archived = status === "archived";
  const addHref = residentListHref(status, search, { mode: "add" });

  function rowAction(resident: Resident, mode: "detail" | "edit" | "restore", label: string) {
    return (
      <PendingModalLink
        href={residentListHref(status, search, { mode, id: resident.id })}
        loadingTitle={label === "Detail" ? "Detail Warga" : label === "Ubah" ? "Ubah Data Warga" : "Pulihkan Warga"}
        closeHref={residentListHref(status, search)}
        className={cn(buttonClasses("secondary", "px-3"), "print:hidden")}
        aria-label={`${label} ${resident.name}`}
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
        title="Data Warga"
        description={groupName}
        actions={canAdd && (
          <PendingModalLink
            href={addHref}
            loadingTitle="Tambah Warga"
            closeHref={residentListHref(status, search)}
            className={buttonClasses("primary", "w-full sm:w-auto print:hidden")}
            scroll={false}
          >
            Tambah Warga
          </PendingModalLink>
        )}
      />

      <div className="flex flex-col gap-3 rounded-md border border-neutral-200 bg-white p-3 sm:flex-row sm:items-center print:hidden">
        <Form
          action="/warga"
          className="flex min-w-0 flex-1 flex-wrap gap-2"
          scroll={false}
        >
          {archived && <input name="status" type="hidden" value="arsip" />}
          <label htmlFor="resident-search" className="sr-only">Cari nama atau alamat</label>
          <input
            key={search}
            id="resident-search"
            name="cari"
            type="search"
            defaultValue={search}
            placeholder="Cari nama atau alamat"
            className="min-h-11 w-full min-w-0 rounded-md border border-neutral-300 px-3 text-sm"
          />
          <NavigationSubmitButton pendingLabel="Mencari…">Cari</NavigationSubmitButton>
          <NavigationFormStatus label="Memuat daftar warga…" />
        </Form>
        <nav aria-label="Status warga" className="grid shrink-0 grid-cols-2 gap-1 rounded-md bg-neutral-100 p-1">
          {(["active", "archived"] as const).map((tab) => (
            <Link
              key={tab}
              href={residentListHref(tab, search)}
              aria-current={status === tab ? "page" : undefined}
              className={cn(
                "grid min-h-11 place-items-center rounded-sm px-4 text-sm font-semibold tabular-nums",
                status === tab ? "bg-white text-brand-700 shadow-sm" : "text-neutral-600 hover:bg-neutral-200",
              )}
              scroll={false}
            >
              {statusLabels[tab]} ({counts[tab]})
              <LinkPendingHint label="Memuat daftar warga…" />
            </Link>
          ))}
        </nav>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={<UsersIcon className="size-6" />}
          title={search ? "Warga tidak ditemukan" : archived ? "Belum ada warga di arsip" : "Belum ada warga aktif"}
          description={search ? "Coba kata kunci nama atau alamat lain." : archived ? undefined : "Data warga aktif akan tampil di sini."}
          action={canAdd && !archived && !search && (
            <PendingModalLink href={addHref} loadingTitle="Tambah Warga" closeHref={residentListHref(status, search)} className={buttonClasses("secondary", "print:hidden")} scroll={false}>
              Tambah Warga Pertama
            </PendingModalLink>
          )}
        />
      ) : (
        <>
          <ul className="grid gap-3 md:hidden" aria-label={`Daftar warga ${statusLabels[status].toLowerCase()}`}>
            {rows.map((resident) => (
              <li key={resident.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-md border border-neutral-200 bg-white p-4">
                <div className="flex min-w-0 flex-1 basis-32 items-start gap-3">
                  <Initials name={resident.name} />
                  <div className="min-w-0 wrap-anywhere">
                    <h2 className="font-semibold">{resident.name}</h2>
                    <p className="text-sm text-neutral-600">{resident.age} tahun</p>
                    <p className="text-sm text-neutral-600">{resident.address ?? "Alamat belum diisi"}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {rowAction(resident, "detail", "Detail")}
                  {canArchive && archived && rowAction(resident, "restore", "Pulihkan")}
                </div>
              </li>
            ))}
          </ul>

          <Table caption={`Daftar warga ${statusLabels[status].toLowerCase()}`} wrapperClassName="hidden md:block">
            <THead>
              <TR>
                <TH>Nama Warga</TH>
                <TH>Alamat</TH>
                <TH>Umur</TH>
                <TH>Kelompok</TH>
                <TH className="text-right print:hidden">Aksi</TH>
              </TR>
            </THead>
            <TBody>
              {rows.map((resident) => (
                <TR key={resident.id} className="even:bg-neutral-50/60">
                  <TD>
                    <div className="flex items-center gap-3 font-semibold text-neutral-900 wrap-anywhere">
                      <Initials name={resident.name} />
                      {resident.name}
                    </div>
                  </TD>
                  <TD className="wrap-anywhere">{resident.address ?? "—"}</TD>
                  <TD className="whitespace-nowrap tabular-nums">{resident.age} tahun</TD>
                  <TD>
                    <span className="inline-block rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800">{groupName}</span>
                  </TD>
                  <TD className="text-right print:hidden">
                    <div className="inline-flex gap-2">
                      {rowAction(resident, "detail", "Detail")}
                      {canEdit && !archived && rowAction(resident, "edit", "Ubah")}
                      {canArchive && archived && rowAction(resident, "restore", "Pulihkan")}
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </>
      )}
    </section>
  );
}
