import Form from "next/form";
import Link from "next/link";

import { InboxIcon } from "@/components/layout/icons";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/empty-state";
import {
  NavigationFormStatus,
  NavigationSubmitButton,
} from "@/components/ui/navigation-submit-button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatDateShort, formatRupiah } from "@/lib/format";
import { cashTypeLabels } from "../labels";
import type { CashBookProps } from "./cash-book";
import { keuanganHref } from "./cash-links";
import { ReportActions } from "./report-actions";
import { ReportAnalytics } from "./report-analytics";

const inputClass =
  "min-h-11 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm";
const presetClass =
  "inline-flex min-h-11 items-center rounded-full border border-neutral-300 px-3 py-1.5 text-xs font-semibold transition-colors hover:border-brand-600 hover:bg-brand-50";

function monthStartOffset(today: string, offset: number): string {
  const [year, month] = today.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function monthEndOffset(today: string, offset: number): string {
  const [year, month] = today.split("-").map(Number);
  const date = new Date(Date.UTC(year, month + offset, 0));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

type CashReportTabProps = Pick<
  CashBookProps,
  "groupName" | "today" | "report" | "reportError" | "reportRange" | "canExport"
>;

export function CashReportTab({
  groupName,
  today,
  report,
  reportError,
  reportRange,
  canExport,
  onRangeNavigate,
}: CashReportTabProps & { onRangeNavigate: (target: string) => void }) {
  const presets = [
    { label: "Bulan ini", startDate: monthStartOffset(today, 0), endDate: today },
    {
      label: "Bulan lalu",
      startDate: monthStartOffset(today, -1),
      endDate: monthEndOffset(today, -1),
    },
    { label: "3 bulan terakhir", startDate: monthStartOffset(today, -2), endDate: today },
  ];

  return (
    <div className="space-y-4">
      {report && (
        <h2 className="text-base font-bold text-neutral-900 sm:text-lg">
          Laporan Kas {groupName} · {formatDateShort(report.startDate)} –{" "}
          {formatDateShort(report.endDate)}
        </h2>
      )}

      <Form
        key={`${reportRange.startDate}-${reportRange.endDate}`}
        action="/keuangan"
        className="space-y-3 rounded-md border border-neutral-200 bg-white p-4 print:hidden"
        scroll={false}
      >
        <input type="hidden" name="tab" value="laporan" />
        <div className="flex flex-wrap gap-2">
          {presets.map(({ label, startDate, endDate }) => (
            <Link
              key={label}
              href={keuanganHref({ tab: "laporan", dari: startDate, sampai: endDate })}
              className={presetClass}
              scroll={false}
              onNavigate={() => onRangeNavigate(`laporan:${startDate}:${endDate}`)}
            >
              {label}
            </Link>
          ))}
        </div>

        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div className="grid max-w-md flex-1 grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="report-start"
                className="text-xs font-semibold text-neutral-700"
              >
                Dari tanggal
              </label>
              <input
                id="report-start"
                name="dari"
                type="date"
                defaultValue={reportRange.startDate}
                className={inputClass}
                required
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="report-end"
                className="text-xs font-semibold text-neutral-700"
              >
                Sampai tanggal
              </label>
              <input
                id="report-end"
                name="sampai"
                type="date"
                defaultValue={reportRange.endDate}
                className={inputClass}
                required
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <NavigationSubmitButton pendingLabel="Memuat laporan…">
              Tampilkan Laporan
            </NavigationSubmitButton>
            {report && (
              <ReportActions report={report} canExport={canExport} />
            )}
          </div>
        </div>
        <NavigationFormStatus label="Memuat laporan…" />
      </Form>

      {reportError ? (
        <p
          role="alert"
          className="rounded-md bg-danger-bg p-4 text-sm text-danger"
        >
          {reportError}
        </p>
      ) : report ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-md border border-neutral-200 bg-white p-4">
              <p className="text-xs text-neutral-600">Saldo Awal</p>
              <p className="mt-1 text-lg font-bold text-neutral-900 tabular-nums">
                {formatRupiah(report.openingBalance)}
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                Sebelum {formatDateShort(report.startDate)}
              </p>
            </div>
            <div className="rounded-md border border-neutral-200 bg-white p-4">
              <p className="text-xs text-neutral-600">
                Total Masuk (Kas Rutin + Lainnya)
              </p>
              <p className="mt-1 text-lg font-bold text-income tabular-nums">
                + {formatRupiah(report.totalIn)}
              </p>
              <p className="mt-1 text-xs text-neutral-500 tabular-nums">
                Iuran {formatRupiah(report.totalKasRutin)} · Lain{" "}
                {formatRupiah(report.totalIncome)}
              </p>
            </div>
            <div className="rounded-md border border-neutral-200 bg-white p-4">
              <p className="text-xs text-neutral-600">Total Keluar</p>
              <p className="mt-1 text-lg font-bold text-expense tabular-nums">
                − {formatRupiah(report.totalOut)}
              </p>
              <p className="mt-1 text-xs text-neutral-500 tabular-nums">
                {report.transactionCount} transaksi aktif
              </p>
            </div>
            <div className="rounded-md border border-brand-200 bg-brand-50 p-4">
              <p className="text-xs font-semibold text-brand-900">
                Saldo Akhir
              </p>
              <p className="mt-1 text-lg font-bold text-brand-900 tabular-nums">
                {formatRupiah(report.closingBalance)}
              </p>
              <p className="mt-1 text-xs text-brand-800">
                Per {formatDateShort(report.endDate)}
              </p>
            </div>
          </div>

          <ReportAnalytics report={report} />

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-neutral-900">
              Rincian per Kategori
            </h2>
            {report.byCategory.length === 0 ? (
              <EmptyState
                icon={<InboxIcon className="size-6" />}
                title="Belum ada transaksi pada periode ini"
                description="Pilih rentang tanggal lain atau catat transaksi baru."
              />
            ) : (
              <Table
                caption={`Rincian transaksi per kategori periode ${formatDateShort(report.startDate)} sampai ${formatDateShort(report.endDate)}`}
              >
                <THead>
                  <TR>
                    <TH>Kategori</TH>
                    <TH>Jenis</TH>
                    <TH className="text-right">Jumlah</TH>
                  </TR>
                </THead>
                <TBody>
                  {report.byCategory.map((row) => (
                    <TR
                      key={`${row.type}-${row.categoryId}`}
                      className="even:bg-neutral-50/60"
                    >
                      <TD className="font-semibold wrap-anywhere text-neutral-900">
                        {row.categoryName}
                      </TD>
                      <TD>{cashTypeLabels[row.type]}</TD>
                      <TD
                        className={cn(
                          "text-right font-semibold whitespace-nowrap tabular-nums",
                          row.type === "expense"
                            ? "text-expense"
                            : "text-income",
                        )}
                      >
                        {row.type === "expense" ? "−" : "+"}{" "}
                        {formatRupiah(row.total)}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
