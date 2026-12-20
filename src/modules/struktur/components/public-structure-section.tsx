import { HierarchyIcon } from "@/components/layout/icons";
import { formatDateShort } from "@/lib/format";
import type { PublicGroupStructure } from "../queries";
import { PublicStructureSnapshotView } from "./public-structure-chart";

/**
 * Menampilkan bagan pengurus dari salinan publik tiap kelompok. Tidak pernah
 * menerima data internal warga, hanya snapshot yang sudah dipublikasikan.
 */
export function PublicStructureSection({
  groups,
}: {
  groups: PublicGroupStructure[];
}) {
  if (groups.length === 0) return null;

  return (
    <section
      aria-labelledby="judul-struktur-pengurus"
      className="mt-8 space-y-4"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-brand-100 text-brand-700"
        >
          <HierarchyIcon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-700">
            Organisasi RT
          </p>
          <h2
            id="judul-struktur-pengurus"
            className="mt-0.5 text-2xl font-bold tracking-tight text-neutral-900"
          >
            Struktur Pengurus
          </h2>
          <p className="mt-1 text-sm leading-6 text-neutral-600">
            Susunan pengurus yang telah dipublikasikan pengurus RT.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {groups.map((group) => (
          <article
            key={group.groupType}
            aria-labelledby={`judul-struktur-${group.groupType}`}
            className="overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-brand-100 bg-linear-to-r from-brand-50 to-white px-5 py-4">
              <div>
                <h3
                  id={`judul-struktur-${group.groupType}`}
                  className="text-lg font-bold text-brand-900"
                >
                  {group.groupLabel}
                </h3>
                <p className="mt-0.5 text-sm font-semibold text-brand-800">
                  {group.period.name}
                </p>
              </div>
              <p className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-brand-800 ring-1 ring-brand-200">
                {formatDateShort(group.period.startDate)} –{" "}
                {formatDateShort(group.period.endDate)}
              </p>
            </div>

            <div className="bg-neutral-100/70 p-4 sm:p-5">
              <PublicStructureSnapshotView
                snapshot={{
                  period: group.period,
                  positions: group.positions,
                }}
              />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
