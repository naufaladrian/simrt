"use client";

import { useRouter } from "next/navigation";
import { useId, useTransition } from "react";

import type { StructurePeriod } from "../types";

export function PeriodSelect({
  periods,
  selectedId,
}: {
  periods: StructurePeriod[];
  selectedId: string | null;
}) {
  const router = useRouter();
  const selectId = useId();
  const [pending, startTransition] = useTransition();

  function handleChange(nextId: string) {
    startTransition(() => {
      router.push(
        nextId
          ? `/struktur?periode=${encodeURIComponent(nextId)}`
          : "/struktur",
        { scroll: false },
      );
    });
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3" aria-busy={pending}>
      <label
        htmlFor={selectId}
        className="shrink-0 text-sm font-semibold text-neutral-900"
      >
        Periode
      </label>
      <select
        id={selectId}
        value={selectedId ?? ""}
        disabled={pending || periods.length === 0}
        onChange={(event) => handleChange(event.target.value)}
        className="min-h-11 w-full min-w-0 rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm disabled:bg-neutral-100 disabled:text-neutral-500 sm:w-auto sm:min-w-64"
      >
        {periods.length === 0 ? (
          <option value="">Belum ada periode</option>
        ) : (
          periods.map((period) => (
            <option key={period.id} value={period.id}>
              {period.name}
            </option>
          ))
        )}
      </select>
      <span role="status" aria-live="polite" className="text-sm font-medium text-brand-700">
        {pending ? "Memuat periode…" : ""}
      </span>
    </div>
  );
}
