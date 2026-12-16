"use client";

import { useRouter } from "next/navigation";
import {
  useId,
  useState,
  useTransition,
  type FormEvent,
} from "react";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import type { ActionFieldErrors } from "@/lib/errors";
import { cashTypeDescriptions, cashTypeLabels } from "../labels";
import type { CashCategory } from "../queries";
import type { CashTransactionType } from "../schema";
import {
  archiveCashCategory,
  createCashCategory,
  updateCashCategory,
} from "../actions";

type Mode = "create" | "edit" | "archive";

const typeOptions: CashTransactionType[] = ["kas_rutin", "income", "expense"];

const fieldClass =
  "min-h-11 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm";
const footerClass = "mt-5 flex flex-wrap justify-end gap-2";

export function CategoryDialog({
  initialMode,
  category,
  defaultType,
  groupName,
  closeHref,
  canCreate,
  canEdit,
  canArchive,
}: {
  initialMode: Mode;
  category: CashCategory | null;
  defaultType: CashTransactionType;
  groupName: string;
  closeHref: string;
  canCreate: boolean;
  canEdit: boolean;
  canArchive: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const formId = useId();
  const [open, setOpen] = useState(true);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ActionFieldErrors>({});
  const [pending, startTransition] = useTransition();
  const [type, setType] = useState<CashTransactionType>(
    category?.type ?? defaultType,
  );

  const archived = category?.archivedAt != null;
  const allowed =
    initialMode === "create"
      ? canCreate
      : initialMode === "edit"
        ? canEdit && category != null && !archived
        : canArchive && category != null && !archived;

  function close() {
    setOpen(false);
    router.replace(closeHref, { scroll: false });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !allowed) return;

    const form = new FormData(event.currentTarget);
    const name = form.get("name");
    const duesStartMonth =
      type === "kas_rutin" ? form.get("duesStartMonth") : undefined;
    setError("");
    setFieldErrors({});

    startTransition(async () => {
      try {
        const result =
          initialMode === "create"
            ? await createCashCategory({ name, type, duesStartMonth })
            : initialMode === "edit"
              ? await updateCashCategory({
                  id: category?.id,
                  name,
                  type,
                  duesStartMonth,
                })
              : await archiveCashCategory({
                  id: category?.id,
                  reason: form.get("reason"),
                });

        if (!result.ok) {
          setError(result.error);
          setFieldErrors(result.fieldErrors ?? {});
          return;
        }

        toast({
          title:
            initialMode === "create"
              ? "Kategori berhasil ditambahkan."
              : initialMode === "edit"
                ? "Kategori berhasil disimpan."
                : "Kategori berhasil diarsipkan.",
          tone: "success",
        });
        close();
      } catch {
        setError("Perubahan gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  function fieldError(field: string) {
    const message = fieldErrors[field]?.[0];
    return message ? (
      <p id={`${formId}-${field}-error`} className="text-sm text-danger">
        {message}
      </p>
    ) : null;
  }

  function fieldProps(field: string) {
    return {
      id: `${formId}-${field}`,
      name: field,
      className: fieldClass,
      "aria-invalid": !!fieldErrors[field],
      "aria-describedby": fieldErrors[field]
        ? `${formId}-${field}-error`
        : undefined,
    };
  }

  const title =
    initialMode === "create"
      ? "Tambah Kategori"
      : initialMode === "edit"
        ? "Ubah Kategori"
        : "Arsipkan Kategori";

  return (
    <Modal open={open} onClose={close} title={title}>
      {!allowed ? (
        <p role="status" className="text-sm text-neutral-700">
          Data kategori tidak tersedia.
        </p>
      ) : initialMode === "archive" ? (
        <form key="archive" onSubmit={submit} aria-busy={pending}>
          <fieldset disabled={pending} className="space-y-4">
            <p className="text-sm leading-6 text-neutral-700 wrap-anywhere">
              Arsipkan kategori <strong>{category?.name}</strong>? Transaksi
              lama tetap dapat dibaca, tetapi kategori ini tidak dapat dipilih
              untuk transaksi baru.
            </p>
            <div className="space-y-1">
              <label
                className="text-sm font-semibold"
                htmlFor={`${formId}-reason`}
              >
                Alasan arsip
              </label>
              <textarea {...fieldProps("reason")} rows={2} required />
              {fieldError("reason")}
            </div>
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
            <div className={footerClass}>
              <Button variant="secondary" onClick={close}>
                Batal
              </Button>
              <Button type="submit" variant="danger">
                {pending ? "Mengarsipkan…" : "Arsipkan"}
              </Button>
            </div>
          </fieldset>
        </form>
      ) : (
        <form key="form" onSubmit={submit} aria-busy={pending}>
          <fieldset disabled={pending} className="space-y-4">
            <p className="rounded-md bg-neutral-50 px-3 py-2 text-sm text-neutral-700">
              Kelompok <strong>{groupName}</strong>
            </p>
            <div className="space-y-1">
              <label
                className="text-sm font-semibold"
                htmlFor={`${formId}-name`}
              >
                Nama kategori
              </label>
              <input
                {...fieldProps("name")}
                defaultValue={category?.name ?? ""}
                required
              />
              {fieldError("name")}
            </div>
            <div className="space-y-1">
              <label
                className="text-sm font-semibold"
                htmlFor={`${formId}-type`}
              >
                Jenis transaksi
              </label>
              <select
                id={`${formId}-type`}
                name="type"
                value={type}
                onChange={(event) =>
                  setType(event.target.value as CashTransactionType)
                }
                className={fieldClass}
                aria-invalid={!!fieldErrors.type}
                aria-describedby={
                  fieldErrors.type ? `${formId}-type-error` : undefined
                }
              >
                {typeOptions.map((option) => (
                  <option key={option} value={option}>
                    {cashTypeLabels[option]}
                  </option>
                ))}
              </select>
              <p className="text-xs text-neutral-600">
                {cashTypeDescriptions[type]}
              </p>
              {fieldError("type")}
            </div>
            {type === "kas_rutin" && (
              <div className="space-y-1">
                <label
                  className="text-sm font-semibold"
                  htmlFor={`${formId}-duesStartMonth`}
                >
                  Iuran mulai ditagih
                </label>
                <input
                  {...fieldProps("duesStartMonth")}
                  type="month"
                  defaultValue={category?.metadata.duesStartMonth ?? ""}
                  aria-describedby={
                    fieldErrors.duesStartMonth
                      ? `${formId}-duesStartMonth-error`
                      : `${formId}-duesStartMonth-hint`
                  }
                />
                <p
                  id={`${formId}-duesStartMonth-hint`}
                  className="text-xs text-neutral-600"
                >
                  Bulan pertama iuran dihitung. Kosongkan agar mengikuti
                  setoran pertama.
                </p>
                {fieldError("duesStartMonth")}
              </div>
            )}
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
            <div className={footerClass}>
              <Button variant="secondary" onClick={close}>
                Batal
              </Button>
              <Button type="submit">
                {pending ? "Menyimpan…" : "Simpan"}
              </Button>
            </div>
          </fieldset>
        </form>
      )}
    </Modal>
  );
}
