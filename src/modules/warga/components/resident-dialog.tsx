"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import type { ActionFieldErrors } from "@/lib/errors";
import { archiveResident, createResident, restoreResident, updateResident } from "../actions";
import type { Resident } from "../queries";

type Mode = "detail" | "add" | "edit" | "archive" | "restore";

const titles: Record<Mode, string> = {
  detail: "Detail Warga",
  add: "Tambah Warga",
  edit: "Ubah Data Warga",
  archive: "Arsipkan Warga",
  restore: "Pulihkan Warga",
};

const successMessages = {
  add: "Warga berhasil ditambahkan.",
  edit: "Data warga berhasil disimpan.",
  archive: "Warga berhasil diarsipkan.",
  restore: "Warga berhasil dipulihkan.",
};

const fieldClass = "min-h-11 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm";
const footerClass = "mt-5 flex flex-wrap justify-end gap-2";

export function ResidentDialog({
  initialMode,
  resident,
  groupName,
  closeHref,
  canEdit,
  canArchive,
}: {
  initialMode: Exclude<Mode, "archive">;
  resident: Resident | null;
  groupName: string;
  closeHref: string;
  canEdit: boolean;
  canArchive: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const formId = useId();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [open, setOpen] = useState(true);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ActionFieldErrors>({});
  const [pending, startTransition] = useTransition();
  const archived = resident?.archivedAt != null;

  function close() {
    setOpen(false);
    router.replace(closeHref, { scroll: false });
  }

  function changeMode(nextMode: Mode) {
    setError("");
    setFieldErrors({});
    setMode(nextMode);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || mode === "detail") return;

    const form = new FormData(event.currentTarget);
    const fields = {
      name: form.get("name"),
      age: form.get("age"),
      address: form.get("address"),
    };
    const id = resident?.id;
    setError("");
    setFieldErrors({});

    startTransition(async () => {
      try {
        const result = mode === "add" ? await createResident(fields)
          : mode === "edit" ? await updateResident({ id, ...fields })
          : mode === "archive" ? await archiveResident({ id, reason: form.get("reason") })
          : await restoreResident({ id });
        if (!result.ok) {
          setError(result.error);
          setFieldErrors(result.fieldErrors ?? {});
          return;
        }
        toast({ title: successMessages[mode], tone: "success" });
        close();
      } catch {
        setError("Perubahan gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  function fieldError(field: string) {
    const message = fieldErrors[field]?.[0];
    return message ? <p id={`${formId}-${field}-error`} className="text-sm text-danger">{message}</p> : null;
  }

  function fieldProps(field: string) {
    return {
      id: `${formId}-${field}`,
      name: field,
      className: fieldClass,
      "aria-invalid": !!fieldErrors[field],
      "aria-describedby": fieldErrors[field] ? `${formId}-${field}-error` : undefined,
    };
  }

  const showDetails = mode === "detail" && resident;
  const showFields = mode === "add" || (mode === "edit" && resident && !archived);
  const showArchive = mode === "archive" && resident && !archived;
  const showRestore = mode === "restore" && resident && archived;

  return (
    <Modal
      open={open}
      onClose={close}
      title={showDetails ? resident.name : titles[mode]}
    >
      {showDetails && (
        <>
          <dl className="grid grid-cols-2 gap-3 rounded-md border border-neutral-200 bg-neutral-50 p-4 text-sm">
            <div className="col-span-2">
              <dt className="text-neutral-600">Alamat</dt>
              <dd className="font-semibold wrap-anywhere">{resident.address ?? "Belum diisi"}</dd>
            </div>
            <div>
              <dt className="text-neutral-600">Kelompok</dt>
              <dd className="font-semibold">{groupName}</dd>
            </div>
            <div>
              <dt className="text-neutral-600">Umur</dt>
              <dd className="font-semibold">{resident.age} tahun</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-neutral-600">Status</dt>
              <dd className="font-semibold">{archived ? "Arsip" : "Aktif"}</dd>
            </div>
            {archived && (
              <div className="col-span-2">
                <dt className="text-neutral-600">Alasan arsip</dt>
                <dd className="font-semibold wrap-anywhere">{resident.archiveReason}</dd>
              </div>
            )}
          </dl>
          <div className={footerClass}>
            {canEdit && !archived && <Button onClick={() => changeMode("edit")}>Ubah Data</Button>}
            {canArchive && !archived && <Button variant="danger" onClick={() => changeMode("archive")}>Arsipkan</Button>}
            {canArchive && archived && <Button onClick={() => changeMode("restore")}>Pulihkan</Button>}
          </div>
        </>
      )}
      {(showFields || showArchive || showRestore) && (
        <form key={mode} onSubmit={submit} aria-busy={pending}>
          <fieldset disabled={pending} className="space-y-4">
            {showFields && (
              <>
                <p className="rounded-md bg-neutral-50 px-3 py-2 text-sm text-neutral-700">Kelompok <strong>{groupName}</strong></p>
                <div className="space-y-1">
                  <label className="text-sm font-semibold" htmlFor={`${formId}-name`}>Nama</label>
                  <input {...fieldProps("name")} defaultValue={resident?.name} required />
                  {fieldError("name")}
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-semibold" htmlFor={`${formId}-age`}>Umur (tahun)</label>
                  <input {...fieldProps("age")} defaultValue={resident?.age} type="number" min={0} step={1} required />
                  {fieldError("age")}
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-semibold" htmlFor={`${formId}-address`}>Alamat (opsional)</label>
                  <textarea {...fieldProps("address")} defaultValue={resident?.address ?? ""} rows={2} />
                  {fieldError("address")}
                </div>
              </>
            )}
            {showArchive && (
              <div className="space-y-2">
                <p className="text-sm text-neutral-700 wrap-anywhere">
                  Arsipkan <strong>{resident.name}</strong> dari daftar warga aktif?
                </p>
                <label className="text-sm font-semibold" htmlFor={`${formId}-reason`}>Alasan arsip</label>
                <textarea {...fieldProps("reason")} rows={2} required />
                {fieldError("reason")}
              </div>
            )}
            {showRestore && (
              <p className="text-sm text-neutral-700 wrap-anywhere">
                Kembalikan <strong>{resident.name}</strong> ke daftar warga aktif?
              </p>
            )}
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <div className={footerClass}>
              <Button variant="secondary" onClick={initialMode === "detail" ? () => changeMode("detail") : close}>
                Batal
              </Button>
              <Button type="submit" variant={mode === "archive" ? "danger" : "primary"}>
                {pending
                  ? mode === "archive"
                    ? "Mengarsipkan…"
                    : mode === "restore"
                      ? "Memulihkan…"
                      : "Menyimpan…"
                  : mode === "archive"
                    ? "Arsipkan"
                    : mode === "restore"
                      ? "Pulihkan"
                      : "Simpan"}
              </Button>
            </div>
          </fieldset>
        </form>
      )}
      {!showDetails && !showFields && !showArchive && !showRestore && (
        <p role="status" className="text-sm text-neutral-700">Data warga tidak tersedia.</p>
      )}
    </Modal>
  );
}
