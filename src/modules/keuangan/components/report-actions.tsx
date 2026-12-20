"use client";

import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import type { CashReport } from "../queries";
import { exportCashReportCsv, exportCashReportXlsx } from "../actions";
import { DownloadIcon, PrinterIcon } from "./icons";

type ExportFormat = "csv" | "xlsx";

function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

export function ReportActions({
  report,
  canExport,
}: {
  report: CashReport;
  canExport: boolean;
}) {
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();
  const [pendingFormat, setPendingFormat] = useState<ExportFormat | null>(null);
  const empty = report.transactionCount === 0;

  function download(format: ExportFormat) {
    startTransition(async () => {
      setPendingFormat(format);
      try {
        const result =
          format === "csv"
            ? await exportCashReportCsv({
                startDate: report.startDate,
                endDate: report.endDate,
              })
            : await exportCashReportXlsx({
                startDate: report.startDate,
                endDate: report.endDate,
              });

        if (!result.ok) {
          toast({ title: result.error, tone: "danger" });
          return;
        }

        const blob = new Blob([decodeBase64(result.data.contentBase64)], {
          type: result.data.mimeType,
        });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = result.data.filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
      } finally {
        setPendingFormat(null);
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      {canExport && empty && (
        <p className="text-sm text-neutral-600">
          Tidak ada transaksi pada periode ini untuk diunduh.
        </p>
      )}
      {canExport && (
        <>
          <Button
            variant="secondary"
            onClick={() => download("csv")}
            disabled={pending}
          >
            <DownloadIcon className="size-4" />
            {pendingFormat === "csv" ? "Menyiapkan CSV…" : "Unduh CSV"}
          </Button>
          <Button
            variant="secondary"
            onClick={() => download("xlsx")}
            disabled={pending}
          >
            <DownloadIcon className="size-4" />
            {pendingFormat === "xlsx" ? "Menyiapkan XLSX…" : "Unduh XLSX"}
          </Button>
        </>
      )}
      <Button variant="secondary" onClick={() => window.print()}>
        <PrinterIcon className="size-4" />
        Cetak
      </Button>
    </div>
  );
}
