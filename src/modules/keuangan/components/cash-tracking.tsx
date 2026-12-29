"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useId, useState, useTransition } from "react";

import { WalletIcon } from "@/components/layout/icons";
import { cn } from "@/components/ui/cn";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { PendingModalLink } from "@/components/ui/url-modal-feedback";
import { formatMonthYear, formatRupiah } from "@/lib/format";
import type { CashCategory } from "../queries";
import { trackingCell, type CompactTracking, type TrackingCell } from "../tracking";
import { PAGE_SIZE } from "@/lib/pagination";
import { usePayment } from "./payment-provider";
import { keuanganHref } from "./cash-links";
import { CheckIcon, SearchIcon, WarningIcon } from "./icons";

type TrackingRow = CompactTracking["rows"][number];
type StatusFilter = "all" | "paid" | "unpaid";

const cellBase =
  "inline-flex h-11 w-11 items-center justify-center rounded-sm border transition";

export function CashTracking({
  tracking,
  today,
  canAdd,
  categories,
  filters,
}: {
  tracking: CompactTracking;
  today: string;
  canAdd: boolean;
  categories: CashCategory[];
  filters: { dari: string; sampai: string; kategori: string; cari: string };
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const { payment, setPayment } = usePayment();
  const paidMark = useRef<HTMLSpanElement>(null);
  const target = payment && payment.categoryId === filters.kategori &&
    payment.month.startsWith(`${tracking.year}-`) ? payment : null;
  const yearId = useId();
  const categoryId = useId();

  const currentYear = Number(today.slice(0, 4));
  const availableYears = Array.from(
    new Set([currentYear + 1, currentYear, currentYear - 1, currentYear - 2, tracking.year]),
  ).sort((a, b) => b - a);

  const search = query.trim().toLowerCase();
  const filteredRows = tracking.rows.filter((row) => {
    if (statusFilter === "paid" && !row.isLunas) return false;
    if (statusFilter === "unpaid" && row.arrears === 0) return false;
    if (
      search &&
      !`${row.residentName} ${row.residentAddress ?? ""}`
        .toLowerCase()
        .includes(search)
    ) {
      return false;
    }
    return true;
  });

  // Setelah melunasi tunggakan terakhir, warga mungkin keluar dari filter.
  if (target && !target.marked) {
    const index = filteredRows.findIndex((row) => row.residentId === target.residentId);
    if (index < 0) {
      if (query) setQuery("");
      if (statusFilter !== "all") setStatusFilter("all");
    } else {
      const targetPage = Math.floor(index / PAGE_SIZE) + 1;
      if (page !== targetPage) setPage(targetPage);
    }
  }

  const pages = Math.ceil(filteredRows.length / PAGE_SIZE);
  const currentPage = Math.min(page, pages || 1);
  const visibleRows = filteredRows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  useEffect(() => {
    const mark = paidMark.current;
    if (!target || target.marked || !mark) return;
    // Centang ini hanya dirender dari rekap server yang sudah diperbarui.
    mark.scrollIntoView({ block: "nearest", inline: "center" });
    const frame = requestAnimationFrame(() => {
      if (mark.isConnected) setPayment({ ...target, marked: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [target, tracking, setPayment]);

  const hrefState = {
    tab: "kas" as const,
    tahun: String(tracking.year),
    dari: filters.dari || undefined,
    sampai: filters.sampai || undefined,
    kategori: filters.kategori,
    cari: filters.cari || undefined,
  };

  function quickPayHref(row: TrackingRow, cell: TrackingCell) {
    return keuanganHref({
      ...hrefState,
      aksi: "tambah",
      jenis: "kas_rutin",
      warga: row.residentId,
      tanggal: today,
      periode: cell.month,
      nominal: tracking.nominal > 0 ? String(tracking.nominal) : undefined,
    });
  }

  function renderCell(row: TrackingRow, cell: TrackingCell) {
    const titlePaid = `Sudah bayar ${cell.fullLabel} ${tracking.year} · ${formatRupiah(cell.totalPaid)}`;

    if (cell.status === "paid") {
      return (
        <span
          className={cn(cellBase, "border-success-bg bg-success-bg text-success")}
          ref={target?.residentId === row.residentId && target.month === cell.month ? paidMark : undefined}
          title={titlePaid}
        >
          <CheckIcon className="size-4" />
          <span className="sr-only">{titlePaid}</span>
        </span>
      );
    }

    if (cell.status === "unpaid" || cell.status === "current") {
      const isCurrent = cell.status === "current";
      const title = `${isCurrent ? "Bulan berjalan" : "Belum bayar"} ${cell.fullLabel} ${tracking.year}${canAdd ? " — klik untuk catat" : ""}`;
      const className = cn(
        cellBase,
        isCurrent
          ? "border-dashed border-warning bg-warning-bg text-warning"
          : "border-danger-bg bg-danger-bg text-danger",
        canAdd && "hover:ring-2 hover:ring-brand-300",
      );

      const content = isCurrent ? (
        <>
          <span className="size-2 rounded-full bg-warning" aria-hidden="true" />
          <span className="sr-only">{title}</span>
        </>
      ) : (
        <>
          <WarningIcon className="size-4" />
          <span className="sr-only">{title}</span>
        </>
      );

      if (!canAdd) {
        return (
          <span className={className} title={title}>
            {content}
          </span>
        );
      }

      return (
        <PendingModalLink
          href={quickPayHref(row, cell)}
          loadingTitle="Catat Kas Rutin"
          closeHref={keuanganHref(hrefState)}
          className={className}
          title={title}
          aria-label={title}
          scroll={false}
          prefetch={false}
        >
          {content}
        </PendingModalLink>
      );
    }

    const titleNone = `Belum ada kewajiban ${cell.fullLabel} ${tracking.year}`;
    return (
      <span
        className={cn(
          cellBase,
          "border-dashed border-neutral-300 bg-neutral-50 text-neutral-400",
        )}
        title={titleNone}
      >
        <span className="size-1.5 rounded-full bg-neutral-300" aria-hidden="true" />
        <span className="sr-only">{titleNone}</span>
      </span>
    );
  }

  return (
    <section
      className="space-y-5 rounded-md border border-neutral-200 bg-white p-4 sm:p-5"
      aria-busy={pending}
    >
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="flex items-center gap-3">
          <span
            className="grid size-12 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-700"
            aria-hidden="true"
          >
            <WalletIcon className="size-6" />
          </span>
          <div>
            <h2 className="text-lg font-bold text-neutral-900">
              Iuran Kas · {tracking.year}
            </h2>
            <p className="mt-0.5 text-xs text-neutral-600">
              {tracking.startMonth && tracking.startSource === "category" ? (
                <>
                  Iuran mulai ditagih{" "}
                  <strong className="font-semibold text-brand-700">
                    {formatMonthYear(tracking.startMonth)}
                  </strong>
                </>
              ) : tracking.startMonth && tracking.startSource === "transaction" ? (
                <>
                  Iuran dihitung mulai{" "}
                  <strong className="font-semibold text-neutral-800">
                    {formatMonthYear(tracking.startMonth)}
                  </strong>{" "}
                  (setoran pertama)
                </>
              ) : (
                "Belum ada periode mulai iuran"
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <label
              htmlFor={categoryId}
              className="text-sm font-semibold text-neutral-700"
            >
              Kategori:
            </label>
            <select
              id={categoryId}
              value={filters.kategori}
              onChange={(event) => {
                const nextCategory = event.target.value;
                startTransition(() => {
                  router.push(
                    keuanganHref({
                      ...hrefState,
                      kategori: nextCategory,
                    }),
                    { scroll: false },
                  );
                });
              }}
              disabled={pending}
              className="min-h-11 min-w-0 max-w-52 rounded-md border border-neutral-300 bg-white px-3 text-sm disabled:opacity-60"
              aria-label="Filter kategori kas rutin"
            >
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                  {category.archivedAt ? " (arsip)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <label
              htmlFor={yearId}
              className="text-sm font-semibold text-neutral-700"
            >
              Tahun:
            </label>
            <select
              id={yearId}
              value={tracking.year}
              onChange={(event) => {
                const nextYear = event.target.value;
                startTransition(() => {
                  router.push(
                    keuanganHref({ ...hrefState, tahun: nextYear }),
                    { scroll: false },
                  );
                });
              }}
              disabled={pending}
              className="min-h-11 rounded-md border border-neutral-300 bg-white px-3 text-sm disabled:opacity-60"
              aria-label="Pilih tahun pemantauan iuran"
            >
              {availableYears.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </div>
          <div className="rounded-sm border border-brand-200 bg-brand-50 px-4 py-2 text-right">
            <p className="text-[11px] font-semibold tracking-wide text-brand-700 uppercase">
              Terkumpul {tracking.year}
            </p>
            <p className="text-base font-bold text-brand-900 tabular-nums">
              {formatRupiah(tracking.totalCollected)}
            </p>
          </div>
          {pending ? (
            <LoadingOverlay label="Memuat pelacakan iuran…" />
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-neutral-100 pt-4 text-sm">
        <span className="inline-flex items-center gap-1.5 font-semibold text-success">
          <CheckIcon className="size-4" />
          {tracking.lunasCount} warga lunas
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold text-danger">
          <WarningIcon className="size-4" />
          {tracking.arrearsCount} warga menunggak
        </span>
        <span className="text-neutral-600">
          {tracking.transactionCount} setoran tercatat
        </span>
        {tracking.year === currentYear && (
          <span className="text-neutral-600">
            · Bulan ini {tracking.paidCurrentMonth}/{tracking.rows.length} warga
            sudah bayar
          </span>
        )}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <SearchIcon
            className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-neutral-500"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => { setQuery(event.target.value); setPage(1); }}
            placeholder="Cari nama atau alamat warga"
            aria-label="Cari nama atau alamat warga"
            className="min-h-11 w-full rounded-md border border-neutral-300 bg-white pr-3 pl-11 text-sm"
          />
        </div>
        <div
          className="grid min-w-0 shrink-0 grid-cols-3 gap-1 rounded-sm bg-neutral-100 p-1 sm:w-96"
          role="group"
          aria-label="Filter status bayar warga"
        >
          {(
            [
              ["all", `Semua (${tracking.rows.length})`],
              ["paid", `Lunas (${tracking.lunasCount})`],
              ["unpaid", `Menunggak (${tracking.arrearsCount})`],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => { setStatusFilter(value); setPage(1); }}
              aria-pressed={statusFilter === value}
              className={cn(
                "min-h-11 min-w-0 rounded-sm px-1 text-xs wrap-anywhere font-semibold transition-colors",
                statusFilter === value
                  ? "bg-white text-brand-700 shadow-sm"
                  : "text-neutral-600 hover:text-neutral-900",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <table className="w-full min-w-[860px] border-collapse text-sm">
          <caption className="sr-only">
            Riwayat pembayaran iuran kas per warga tahun {tracking.year}
          </caption>
          <thead>
            <tr className="border-b border-neutral-200">
              <th
                scope="col"
                className="sticky left-0 z-10 bg-white py-3 pr-4 text-left text-xs font-semibold tracking-wide text-neutral-600 uppercase"
              >
                Warga
              </th>
              {tracking.months.map((month) => (
                <th
                  key={month.key}
                  scope="col"
                  className={cn(
                    "px-1 py-3 text-center text-xs font-semibold",
                    month.isCurrent ? "text-brand-700" : "text-neutral-600",
                  )}
                >
                  {month.shortLabel}
                </th>
              ))}
              <th
                scope="col"
                className="py-3 pr-1 pl-3 text-right text-xs font-semibold tracking-wide text-neutral-600 uppercase"
              >
                Tunggak
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {filteredRows.length === 0 ? (
              <tr>
                <td
                  colSpan={tracking.months.length + 2}
                  className="py-10 text-center text-sm text-neutral-600"
                >
                  {tracking.rows.length === 0
                    ? "Belum ada warga aktif di kelompok ini."
                    : "Tidak ada warga yang sesuai filter pencarian."}
                </td>
              </tr>
            ) : (
              visibleRows.map((row) => (
                <tr key={row.residentId} className="group">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 bg-white py-3 pr-4 text-left font-normal group-hover:bg-neutral-50"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[10px] font-bold text-brand-900"
                        aria-hidden="true"
                      >
                        {row.initials}
                      </span>
                      <div className="min-w-0">
                        <p className="max-w-36 truncate font-semibold text-neutral-900">
                          {row.residentName}
                        </p>
                        <p className="max-w-36 truncate text-[11px] text-neutral-500">
                          {row.residentAddress || "—"}
                        </p>
                      </div>
                    </div>
                  </th>
                  {tracking.months.map((month, index) => (
                    <td key={month.key} className="px-1 py-3 text-center">
                      {renderCell(row, trackingCell(month, row.payments[index], tracking.startMonth, today.slice(0, 7)))}
                    </td>
                  ))}
                  <td className="py-3 pr-1 pl-3 text-right">
                    {row.dueCount === 0 ? (
                      <span
                        className="text-xs text-neutral-400"
                        title="Belum ada kewajiban iuran pada tahun ini"
                      >
                        —
                      </span>
                    ) : row.arrears === 0 ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-success">
                        <CheckIcon className="size-3.5" />
                        Lunas
                      </span>
                    ) : (
                      <div>
                        <span className="text-xs font-bold text-danger">
                          {row.arrears} bulan
                        </span>
                        {tracking.nominal > 0 && (
                          <p className="text-[11px] text-neutral-500 tabular-nums">
                            {formatRupiah(row.arrears * tracking.nominal)}
                          </p>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <nav aria-label="Halaman rekap kas rutin" className="flex flex-wrap items-center justify-center gap-2 text-sm print:hidden">
          <button type="button" className="min-h-11 px-2 font-semibold text-brand-700 disabled:text-neutral-500"
            disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Sebelumnya</button>
          <span aria-live="polite">{currentPage} dari {pages}</span>
          <button type="button" className="min-h-11 px-2 font-semibold text-brand-700 disabled:text-neutral-500"
            disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>Berikutnya</button>
        </nav>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-neutral-100 pt-4 text-xs text-neutral-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex size-5 items-center justify-center rounded-sm border border-success-bg bg-success-bg text-success">
            <CheckIcon className="size-3" />
          </span>
          Sudah bayar
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex size-5 items-center justify-center rounded-sm border border-danger-bg bg-danger-bg text-danger">
            <WarningIcon className="size-3" />
          </span>
          Belum bayar
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex size-5 items-center justify-center rounded-sm border border-dashed border-warning bg-warning-bg">
            <span className="size-1.5 rounded-full bg-warning" />
          </span>
          Bulan berjalan
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex size-5 items-center justify-center rounded-sm border border-dashed border-neutral-300 bg-neutral-50">
            <span className="size-1.5 rounded-full bg-neutral-300" />
          </span>
          Belum ada kewajiban
        </span>
      </div>
    </section>
  );
}
