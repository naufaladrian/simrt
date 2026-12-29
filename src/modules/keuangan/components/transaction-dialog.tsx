"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useState,
  useTransition,
  type FormEvent,
} from "react";

import { Button, buttonClasses } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import type { ActionFieldErrors } from "@/lib/errors";
import {
  formatDateShort,
  formatDateTime,
  formatMonthYear,
  formatRupiah,
} from "@/lib/format";
import { MAX_DUES_YEAR, MIN_DUES_YEAR } from "../dues-period";
import { cashTypeLabels } from "../labels";
import type { CashCategory, CashTransaction, ResidentOption } from "../queries";
import type { CashTransactionType } from "../schema";
import { cancelCashTransaction, createCashTransaction } from "../actions";
import { usePayment } from "./payment-provider";
import { CheckIcon } from "./icons";
import { keuanganHref } from "./cash-links";

type Mode = "detail" | "create" | "cancel";

const typeOptions: CashTransactionType[] = ["kas_rutin", "income", "expense"];

const fieldClass =
  "min-h-11 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm";
const footerClass = "mt-5 flex flex-wrap justify-end gap-2";

export function TransactionDialog({
  trackingCategoryId,
  trackingYear,
  initialMode,
  transaction,
  categories,
  residents,
  residentError,
  groupName,
  closeHref,
  defaultType,
  today,
  prefill,
  canCreate,
  canCancel,
}: {
  trackingCategoryId?: string;
  trackingYear?: number;
  initialMode: Mode;
  transaction: CashTransaction | null;
  categories: CashCategory[];
  residents: ResidentOption[];
  residentError?: string;
  groupName: string;
  closeHref: string;
  defaultType: CashTransactionType;
  today: string;
  prefill?: {
    categoryId?: string;
    residentId?: string;
    transactionDate?: string;
    periodMonth?: string;
    amount?: number;
  };
  canCreate: boolean;
  canCancel: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { payment, setPayment } = usePayment();
  const [delayed, setDelayed] = useState(false);
  useEffect(() => {
    if (!payment) return;
    if (payment.marked) {
      toast({ title: "Kas rutin sudah terbayar.", tone: "success" });
      router.replace(payment.closeHref, { scroll: false });
      return;
    }
    const timeout = setTimeout(() => setDelayed(true), 8000);
    return () => clearTimeout(timeout);
  }, [payment, router, toast]);
  const formId = useId();
  const initialType = transaction?.type ?? defaultType;
  const initialActiveCategories = categories.filter(
    (category) =>
      category.type === initialType && category.archivedAt == null,
  );
  const [mode, setMode] = useState<Mode>(initialMode);
  const [open, setOpen] = useState(true);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ActionFieldErrors>({});
  const [pending, startTransition] = useTransition();
  const [type, setType] = useState<CashTransactionType>(initialType);
  const [categoryId, setCategoryId] = useState(
    transaction?.categoryId ??
      initialActiveCategories.find((category) => category.id === prefill?.categoryId)?.id ??
      initialActiveCategories[0]?.id ??
      "",
  );
  const [residentId, setResidentId] = useState(
    transaction?.residentId ??
      (initialType === "kas_rutin" ? (prefill?.residentId ?? "") : ""),
  );
  const initialTransactionDate = prefill?.transactionDate || today;
  const [transactionDate, setTransactionDate] = useState(initialTransactionDate);
  const [periodMonth, setPeriodMonth] = useState(
    prefill?.periodMonth || initialTransactionDate.slice(0, 7),
  );
  const [periodMonthTouched, setPeriodMonthTouched] = useState(
    Boolean(prefill?.periodMonth),
  );

  const activeCategories = categories.filter(
    (category) => category.type === type && category.archivedAt == null,
  );
  const canSubmit =
    activeCategories.length > 0 &&
    (type !== "kas_rutin" || residents.length > 0);
  const selectedCategory = categories.find(
    (category) => category.id === categoryId,
  );
  const selectedCategoryName = selectedCategory?.name ?? "Kategori";
  const selectedDuesStart = selectedCategory?.metadata.duesStartMonth ?? "";
  const selectedResidentName =
    residents.find((resident) => resident.id === residentId)?.name ??
    "Nama warga";

  function close() {
    setOpen(false);
    router.replace(payment?.closeHref ?? closeHref, { scroll: false });
  }

  function changeMode(nextMode: Mode) {
    setError("");
    setFieldErrors({});
    setMode(nextMode);
  }

  function handleTypeChange(nextType: CashTransactionType) {
    const nextCategories = categories.filter(
      (category) =>
        category.type === nextType && category.archivedAt == null,
    );
    setType(nextType);
    setCategoryId(nextCategories[0]?.id ?? "");
    setResidentId(
      nextType === "kas_rutin" ? (prefill?.residentId ?? "") : "",
    );
    setError("");
    setFieldErrors({});
  }

  function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || payment || !canCreate) return;

    const form = new FormData(event.currentTarget);
    const fields = {
      type,
      categoryId: form.get("categoryId"),
      residentId: type === "kas_rutin" ? form.get("residentId") : undefined,
      amount: form.get("amount"),
      transactionDate: form.get("transactionDate"),
      periodMonth:
        type === "kas_rutin" ? form.get("periodMonth") : undefined,
      description: form.get("description"),
    };
    setError("");
    setFieldErrors({});

    startTransition(async () => {
      try {
        const result = await createCashTransaction(fields);
        if (!result.ok) {
          setError(result.error);
          setFieldErrors(result.fieldErrors ?? {});
          return;
        }
        if (type === "kas_rutin") {
          const tahun = periodMonth.slice(0, 4);
          const sameView = trackingCategoryId === categoryId && trackingYear === Number(tahun);
          const destination = { tab: "kas" as const, kategori: categoryId, tahun };
          setPayment({
            categoryId,
            residentId,
            month: periodMonth,
            closeHref: sameView ? closeHref : keuanganHref(destination),
          });
          if (!sameView) {
            router.replace(keuanganHref({ ...destination, aksi: "tambah", jenis: "kas_rutin" }), { scroll: false });
          }
          return;
        }
        toast({ title: "Transaksi berhasil dicatat.", tone: "success" });
        close();
      } catch {
        setError("Perubahan gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  function submitCancel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !canCancel || !transaction) return;

    const form = new FormData(event.currentTarget);
    const id = transaction.id;
    const reason = form.get("reason");
    setError("");
    setFieldErrors({});

    startTransition(async () => {
      try {
        const result = await cancelCashTransaction({ id, reason });
        if (!result.ok) {
          setError(result.error);
          setFieldErrors(result.fieldErrors ?? {});
          return;
        }
        toast({ title: "Transaksi berhasil dibatalkan.", tone: "success" });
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

  const showDetail = mode === "detail" && transaction;
  const showCancel = mode === "cancel" && transaction;
  const showCreate = mode === "create" && canCreate;
  const createTitle =
    type === "kas_rutin"
      ? "Catat Kas Rutin"
      : type === "income"
        ? "Catat Pemasukan"
        : "Catat Pengeluaran";

  return (
    <Modal
      open={open}
      dismissible={!(showCreate && type === "kas_rutin" && pending) && (!payment || delayed)}
      onClose={close}
      title={
        showDetail
          ? "Detail Transaksi"
          : showCancel
            ? "Batalkan Transaksi"
            : createTitle
      }
    >
      {showDetail && (
        <>
          <dl className="grid grid-cols-2 gap-3 rounded-md border border-neutral-200 bg-neutral-50 p-4 text-sm">
            <div className="col-span-2">
              <dt className="text-neutral-600">Deskripsi</dt>
              <dd className="font-semibold wrap-anywhere">
                {transaction.description}
              </dd>
            </div>
            <div>
              <dt className="text-neutral-600">Jenis</dt>
              <dd className="font-semibold">
                {cashTypeLabels[transaction.type]}
              </dd>
            </div>
            <div>
              <dt className="text-neutral-600">Kategori</dt>
              <dd className="font-semibold wrap-anywhere">
                {transaction.categoryName}
                {transaction.categoryArchivedAt ? " (arsip)" : ""}
              </dd>
            </div>
            <div>
              <dt className="text-neutral-600">Tanggal</dt>
              <dd className="font-semibold">
                {formatDateShort(transaction.transactionDate)}
              </dd>
            </div>
            {transaction.type === "kas_rutin" && transaction.periodMonth && (
              <div>
                <dt className="text-neutral-600">Bulan iuran</dt>
                <dd className="font-semibold">
                  {formatMonthYear(transaction.periodMonth.slice(0, 7))}
                </dd>
              </div>
            )}
            <div>
              <dt className="text-neutral-600">Nominal</dt>
              <dd className="font-semibold tabular-nums">
                {formatRupiah(transaction.amount)}
              </dd>
            </div>
            {transaction.type === "kas_rutin" && (
              <div className="col-span-2">
                <dt className="text-neutral-600">Warga</dt>
                <dd className="font-semibold wrap-anywhere">
                  {transaction.residentName ?? "—"}
                </dd>
              </div>
            )}
            <div>
              <dt className="text-neutral-600">Dicatat oleh</dt>
              <dd className="font-semibold wrap-anywhere">
                {transaction.createdByName}
              </dd>
            </div>
            <div>
              <dt className="text-neutral-600">Waktu pencatatan</dt>
              <dd className="font-semibold">
                {formatDateTime(transaction.createdAt)}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-neutral-600">Status</dt>
              <dd className="font-semibold">
                {transaction.cancelledAt ? "Dibatalkan" : "Aktif"}
              </dd>
            </div>
            {transaction.cancelledAt && (
              <>
                <div className="col-span-2">
                  <dt className="text-neutral-600">Alasan pembatalan</dt>
                  <dd className="font-semibold wrap-anywhere">
                    {transaction.cancelReason ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-neutral-600">Dibatalkan oleh</dt>
                  <dd className="font-semibold wrap-anywhere">
                    {transaction.cancelledByName ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-neutral-600">Waktu pembatalan</dt>
                  <dd className="font-semibold">
                    {formatDateTime(transaction.cancelledAt)}
                  </dd>
                </div>
              </>
            )}
          </dl>
          <div className={footerClass}>
            <Button variant="secondary" onClick={close}>
              Tutup
            </Button>
            {canCancel && !transaction.cancelledAt && (
              <Button variant="danger" onClick={() => changeMode("cancel")}>
                Batalkan Transaksi
              </Button>
            )}
          </div>
        </>
      )}

      {showCancel && (
        <form key="cancel" onSubmit={submitCancel} aria-busy={pending}>
          <fieldset disabled={pending} className="space-y-4">
            <p className="text-sm leading-6 text-neutral-700 wrap-anywhere">
              Batalkan transaksi <strong>{transaction.description}</strong>{" "}
              senilai <strong>{formatRupiah(transaction.amount)}</strong>?
              Transaksi tetap tersimpan di riwayat dan tidak dihitung dalam
              saldo.
            </p>
            <div className="space-y-1">
              <label
                className="text-sm font-semibold"
                htmlFor={`${formId}-reason`}
              >
                Alasan pembatalan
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
              <Button
                variant="secondary"
                onClick={() =>
                  initialMode === "detail" ? changeMode("detail") : close()
                }
              >
                Kembali
              </Button>
              <Button type="submit" variant="danger">
                {pending ? "Membatalkan…" : "Batalkan Transaksi"}
              </Button>
            </div>
          </fieldset>
        </form>
      )}

      {showCreate && payment && (
        <div role="status" className="space-y-3 text-sm">
          {payment.marked ? (
            <p className="flex items-center gap-2 font-semibold text-success">
              <CheckIcon className="size-5" /> Terbayar · {formatMonthYear(payment.month)}
            </p>
          ) : delayed ? (
            <>
              <p>Pembayaran sudah tersimpan. Tanda terbayar belum muncul. Jangan catat ulang.</p>
              <Button variant="secondary" onClick={() => router.refresh()}>Muat ulang rekap</Button>
            </>
          ) : (
            <p>Pembayaran tersimpan. Memperbarui tanda terbayar…</p>
          )}
        </div>
      )}
      {showCreate && !payment && (
        <form key="create" onSubmit={submitCreate} aria-busy={pending}>
          <fieldset disabled={pending} className="space-y-4">
            <p className="rounded-md bg-neutral-50 px-3 py-2 text-sm text-neutral-700">
              Kelompok <strong>{groupName}</strong>
            </p>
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
                  handleTypeChange(event.target.value as CashTransactionType)
                }
                className={fieldClass}
              >
                {typeOptions.map((option) => (
                  <option key={option} value={option}>
                    {cashTypeLabels[option]}
                  </option>
                ))}
              </select>
            </div>

            {activeCategories.length === 0 ? (
              <div
                role="status"
                className="space-y-2 rounded-md border border-warning/30 bg-warning-bg p-3 text-sm text-warning"
              >
                <p>
                  Belum ada kategori aktif untuk {cashTypeLabels[type]}. Buat
                  kategori pertama terlebih dahulu.
                </p>
                <Link
                  href={keuanganHref({
                    tab: "kategori",
                    aksi: "kategori-tambah",
                    jenis: type,
                  })}
                  className={buttonClasses("secondary", "px-3")}
                  scroll={false}
                >
                  Buat Kategori
                </Link>
              </div>
            ) : (
              <div className="space-y-1">
                <label
                  className="text-sm font-semibold"
                  htmlFor={`${formId}-categoryId`}
                >
                  Kategori
                </label>
                <select
                  {...fieldProps("categoryId")}
                  value={categoryId}
                  onChange={(event) => setCategoryId(event.target.value)}
                  required
                >
                  <option value="">Pilih kategori</option>
                  {activeCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
                {fieldError("categoryId")}
              </div>
            )}

            {type === "kas_rutin" && (
              <div className="space-y-1">
                <label
                  className="text-sm font-semibold"
                  htmlFor={`${formId}-residentId`}
                >
                  Warga
                </label>
                {residentError ? (
                  <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">
                    {residentError}
                  </p>
                ) : residents.length === 0 ? (
                  <p className="rounded-md bg-neutral-100 px-3 py-2 text-sm text-neutral-600">
                    Belum ada warga aktif di kelompok ini.
                  </p>
                ) : (
                  <select
                    {...fieldProps("residentId")}
                    value={residentId}
                    onChange={(event) => setResidentId(event.target.value)}
                    required
                  >
                    <option value="">Pilih warga</option>
                    {residents.map((resident) => (
                      <option key={resident.id} value={resident.id}>
                        {resident.name}
                        {resident.address ? ` — ${resident.address}` : ""}
                      </option>
                    ))}
                  </select>
                )}
                {fieldError("residentId")}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  className="text-sm font-semibold"
                  htmlFor={`${formId}-amount`}
                >
                  Nominal (Rp)
                </label>
                <input
                  {...fieldProps("amount")}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  defaultValue={prefill?.amount ?? ""}
                  required
                />
                {fieldError("amount")}
              </div>
              <div className="space-y-1">
                <label
                  className="text-sm font-semibold"
                  htmlFor={`${formId}-transactionDate`}
                >
                  Tanggal transaksi
                </label>
                <input
                  {...fieldProps("transactionDate")}
                  type="date"
                  value={transactionDate}
                  onChange={(event) => {
                    const value = event.target.value;
                    setTransactionDate(value);
                    if (!periodMonthTouched && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
                      setPeriodMonth(value.slice(0, 7));
                    }
                  }}
                  required
                />
                {fieldError("transactionDate")}
              </div>
            </div>

            {type === "kas_rutin" && (
              <div className="space-y-1">
                <label
                  className="text-sm font-semibold"
                  htmlFor={`${formId}-periodMonth`}
                >
                  Bulan iuran
                </label>
                <input
                  {...fieldProps("periodMonth")}
                  type="month"
                  min={`${MIN_DUES_YEAR}-01`}
                  max={`${MAX_DUES_YEAR}-12`}
                  value={periodMonth}
                  onChange={(event) => {
                    setPeriodMonth(event.target.value);
                    setPeriodMonthTouched(true);
                  }}
                  required
                />
                <p className="text-xs text-neutral-600">
                  Pilih bulan iuran tahun {MIN_DUES_YEAR}–{MAX_DUES_YEAR}. Boleh berbeda dari tanggal bayar.
                </p>
                {fieldError("periodMonth")}
              </div>
            )}

            <div className="space-y-1">
              <label
                className="text-sm font-semibold"
                htmlFor={`${formId}-description`}
              >
                {type === "kas_rutin" ? "Deskripsi (opsional)" : "Deskripsi"}
              </label>
              <textarea
                {...fieldProps("description")}
                rows={2}
                maxLength={500}
                required={type !== "kas_rutin"}
                placeholder={
                  type === "kas_rutin"
                    ? `${selectedCategoryName} - ${selectedResidentName}`
                    : undefined
                }
              />
              {fieldError("description")}
              {type === "kas_rutin" && (
                <p className="text-xs text-neutral-600">
                  {selectedDuesStart ? (
                    <>
                      Iuran kategori ini mulai ditagih{" "}
                      <strong className="font-semibold text-brand-700">
                        {formatMonthYear(selectedDuesStart)}
                      </strong>
                      .
                    </>
                  ) : (
                    "Iuran mulai dihitung dari setoran pertama kategori ini."
                  )}
                </p>
              )}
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
              <Button type="submit" disabled={!canSubmit}>
                {pending ? "Menyimpan…" : "Simpan Transaksi"}
              </Button>
            </div>
          </fieldset>
        </form>
      )}

      {!showDetail && !showCancel && !showCreate && (
        <p role="status" className="text-sm text-neutral-700">
          Data transaksi tidak tersedia.
        </p>
      )}
    </Modal>
  );
}
