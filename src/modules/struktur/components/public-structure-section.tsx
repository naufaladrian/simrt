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
      className="mt-12 sm:mt-16"
    >
      <div className="border-b border-neutral-200 pb-5">
        <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-700">
          <span aria-hidden="true" className="h-px w-5 bg-brand-600" />
          Organisasi RT
        </p>
        <h2
          id="judul-struktur-pengurus"
          className="mt-2 text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl"
        >
          Struktur Pengurus
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600">
          Susunan pengurus yang telah dipublikasikan pengurus RT.
        </p>
      </div>

      <div className="mt-6 space-y-5">
        {groups.map((group) => (
          <article
            key={group.groupType}
            aria-labelledby={`judul-struktur-${group.groupType}`}
            className="overflow-hidden rounded-lg border border-neutral-200 bg-white"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-neutral-200 px-5 py-4 sm:px-6">
              <div>
                <h3
                  id={`judul-struktur-${group.groupType}`}
                  className="text-lg font-bold tracking-tight text-neutral-900"
                >
                  {group.groupLabel}
                </h3>
                <p className="mt-0.5 text-sm text-neutral-600">
                  {group.period.name}
                </p>
              </div>
              <p className="text-xs tabular-nums text-neutral-500">
                {formatDateShort(group.period.startDate)} –{" "}
                {formatDateShort(group.period.endDate)}
              </p>
            </div>

            <div className="bg-neutral-50/60 p-4 sm:p-6">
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
