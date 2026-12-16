"use client";

import { useTransition } from "react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import type { CashReport } from "../queries";
import { exportCashReportCsv } from "../actions";
import { DownloadIcon, PrinterIcon } from "./icons";

export function ReportActions({
  report,
  canExport,
}: {
  report: CashReport;
  canExport: boolean;
}) {
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();

  function downloadCsv() {
    startTransition(async () => {
      const result = await exportCashReportCsv({
        startDate: report.startDate,
        endDate: report.endDate,
      });
      if (!result.ok) {
        toast({ title: result.error, tone: "danger" });
        return;
      }
      const blob = new Blob([result.data.csv], {
        type: "text/csv;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.data.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    });
  }

  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      {canExport && (
        <Button variant="secondary" onClick={downloadCsv} disabled={pending}>
          <DownloadIcon className="size-4" />
          {pending ? "Menyiapkan..." : "Unduh CSV"}
        </Button>
      )}
      <Button variant="secondary" onClick={() => window.print()}>
        <PrinterIcon className="size-4" />
        Cetak
      </Button>
    </div>
  );
}
