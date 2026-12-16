"use client";

import { useState } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/components/ui/cn";
import { formatDateShort, formatRupiah } from "@/lib/format";
import type { CashReport } from "../queries";
import { SearchIcon } from "./icons";

const monthShortNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

const compositionPalette = [
  "bg-expense",
  "bg-info",
  "bg-brand-600",
  "bg-warning",
  "bg-neutral-500",
  "bg-brand-400",
];

function formatMonthLabel(ym: string): string {
  const [year, month] = ym.split("-");
  const index = Number(month) - 1;
  return `${monthShortNames[index] ?? month} ${year}`;
}

const toggleButtonClass =
  "inline-flex min-h-11 items-center self-start px-2 text-sm font-semibold text-brand-700 hover:underline print:hidden";

export function ReportAnalytics({ report }: { report: CashReport }) {
  const [showTrendTable, setShowTrendTable] = useState(false);
  const [showCompTable, setShowCompTable] = useState(false);

  const maxMonthValue = Math.max(
    1,
    ...report.monthly.flatMap((month) => [month.totalIn, month.totalOut]),
  );

  const expenseCategories = report.byCategory
    .filter((row) => row.type === "expense")
    .sort((a, b) => b.total - a.total);
  const totalExpense =
    expenseCategories.reduce((sum, row) => sum + row.total, 0) || 1;
  const topCategory = expenseCategories[0];
  const topPercent = topCategory
    ? Math.round((topCategory.total / totalExpense) * 100)
    : 0;

  return (
    <div className="space-y-5">
      <section className="rounded-md border border-neutral-200 bg-white p-4 sm:p-5">
        <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-lg font-bold text-neutral-900">
              Tren Pemasukan Total dan Pengeluaran per Bulan
            </h3>
            <p className="text-sm text-neutral-600">
              Periode {formatDateShort(report.startDate)} –{" "}
              {formatDateShort(report.endDate)}.
            </p>
          </div>
          {report.monthly.length > 0 && (
            <button
              type="button"
              onClick={() => setShowTrendTable((current) => !current)}
              className={toggleButtonClass}
            >
              {showTrendTable
                ? "Lihat sebagai grafik"
                : "Lihat sebagai tabel"}
            </button>
          )}
        </div>

        {report.monthly.length === 0 ? (
          <EmptyState
            icon={<SearchIcon className="size-6" />}
            title="Belum ada transaksi pada periode ini"
            description="Pilih rentang tanggal lain atau catat transaksi baru."
            className="border-0 py-6"
          />
        ) : showTrendTable ? (
          <Table caption="Tren total pemasukan dan pengeluaran per bulan">
            <THead>
              <TR>
                <TH>Bulan</TH>
                <TH className="text-right">Kas Masuk</TH>
                <TH className="text-right">Pengeluaran</TH>
              </TR>
            </THead>
            <TBody>
              {report.monthly.map((month) => (
                <TR key={month.month} className="even:bg-neutral-50/60">
                  <TD className="font-medium text-neutral-900">
                    {formatMonthLabel(month.month)}
                  </TD>
                  <TD className="text-right font-semibold whitespace-nowrap text-income tabular-nums">
                    + {formatRupiah(month.totalIn)}
                  </TD>
                  <TD className="text-right font-semibold whitespace-nowrap text-expense tabular-nums">
                    − {formatRupiah(month.totalOut)}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-4 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-neutral-700">
                <span className="size-3 rounded-sm bg-brand-600" aria-hidden="true" />
                Total Masuk
              </span>
              <span className="inline-flex items-center gap-1.5 text-neutral-700">
                <span className="size-3 rounded-sm bg-expense" aria-hidden="true" />
                Pengeluaran
              </span>
            </div>
            <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-3">
              {report.monthly.map((month) => {
                const inHeight = Math.max(
                  8,
                  Math.round((month.totalIn / maxMonthValue) * 112),
                );
                const outHeight = Math.max(
                  8,
                  Math.round((month.totalOut / maxMonthValue) * 112),
                );

                return (
                  <div
                    key={month.month}
                    className="flex flex-col items-center rounded-sm border border-neutral-200 p-3"
                  >
                    <div className="flex h-36 w-full items-end justify-center gap-3">
                      <div className="flex flex-col items-center gap-1">
                        <span className="text-[11px] font-semibold text-income tabular-nums">
                          {formatRupiah(month.totalIn)}
                        </span>
                        <div
                          className="w-9 rounded-t bg-brand-600"
                          style={{ height: `${inHeight}px` }}
                          title={`Total masuk ${formatMonthLabel(month.month)}: ${formatRupiah(month.totalIn)}`}
                        />
                      </div>
                      <div className="flex flex-col items-center gap-1">
                        <span className="text-[11px] font-semibold text-expense tabular-nums">
                          {formatRupiah(month.totalOut)}
                        </span>
                        <div
                          className="w-9 rounded-t bg-expense"
                          style={{ height: `${outHeight}px` }}
                          title={`Pengeluaran ${formatMonthLabel(month.month)}: ${formatRupiah(month.totalOut)}`}
                        />
                      </div>
                    </div>
                    <p className="mt-2 text-xs font-bold text-neutral-900">
                      {formatMonthLabel(month.month)}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <section className="rounded-md border border-neutral-200 bg-white p-4 sm:p-5">
        <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-lg font-bold text-neutral-900">
              Komposisi Pengeluaran per Kategori
            </h3>
            <p className="text-sm text-neutral-700">
              {topCategory
                ? `Pengeluaran terbesar: ${topCategory.categoryName} (${topPercent}% dari total pengeluaran).`
                : "Belum ada pengeluaran pada periode ini."}
            </p>
          </div>
          {expenseCategories.length > 0 && (
            <button
              type="button"
              onClick={() => setShowCompTable((current) => !current)}
              className={toggleButtonClass}
            >
              {showCompTable
                ? "Lihat sebagai grafik"
                : "Lihat sebagai tabel"}
            </button>
          )}
        </div>

        {expenseCategories.length > 0 &&
          (showCompTable ? (
            <Table caption="Komposisi pengeluaran per kategori">
              <THead>
                <TR>
                  <TH>Kategori</TH>
                  <TH className="text-right">Jumlah</TH>
                  <TH className="text-right">Persentase</TH>
                </TR>
              </THead>
              <TBody>
                {expenseCategories.map((row) => (
                  <TR key={row.categoryId} className="even:bg-neutral-50/60">
                    <TD className="font-medium wrap-anywhere text-neutral-900">
                      {row.categoryName}
                    </TD>
                    <TD className="text-right font-semibold whitespace-nowrap tabular-nums">
                      {formatRupiah(row.total)}
                    </TD>
                    <TD className="text-right whitespace-nowrap tabular-nums">
                      {Math.round((row.total / totalExpense) * 100)}%
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : (
            <div className="space-y-3 pt-1">
              {expenseCategories.map((row, index) => {
                const percent = Math.round((row.total / totalExpense) * 100);
                const width = row.total > 0 ? Math.max(percent, 2) : 0;
                return (
                  <div key={row.categoryId}>
                    <div className="mb-1 flex justify-between gap-3 text-sm">
                      <span className="font-medium wrap-anywhere text-neutral-900">
                        {row.categoryName}
                      </span>
                      <span className="shrink-0 font-semibold text-neutral-800 tabular-nums">
                        {formatRupiah(row.total)} ({percent}%)
                      </span>
                    </div>
                    <div className="h-3 overflow-hidden rounded-full bg-neutral-100">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          compositionPalette[index % compositionPalette.length],
                        )}
                        style={{ width: `${width}%` }}
                        role="presentation"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
      </section>
    </div>
  );
}
