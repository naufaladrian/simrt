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
      <div>
        <h2
          id="judul-struktur-pengurus"
          className="text-2xl font-bold text-neutral-900"
        >
          Struktur Pengurus
        </h2>
        <p className="mt-1 text-sm leading-6 text-neutral-600">
          Susunan pengurus yang telah dipublikasikan pengurus RT.
        </p>
      </div>

      <div className="space-y-4">
        {groups.map((group) => (
          <article
            key={group.groupType}
            aria-labelledby={`judul-struktur-${group.groupType}`}
            className="overflow-hidden rounded-lg border border-neutral-200 bg-white"
          >
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-neutral-200 bg-brand-50 px-5 py-4">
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
              <p className="text-xs font-semibold text-brand-800">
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
