import { LeafIcon } from "@/components/layout/icons";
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
      className="mt-12 sm:mt-20"
    >
      <div className="mb-7 max-w-2xl">
        <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-brand-100 px-3 py-1 text-sm font-semibold text-brand-700">
          <LeafIcon className="h-4 w-4 text-brand-600" />
          Organisasi RT
        </p>
        <h2
          id="judul-struktur-pengurus"
          className="text-[clamp(1.8rem,5vw,2.6rem)] font-bold leading-tight tracking-[-0.025em] text-brand-900"
        >
          Struktur Pengurus
        </h2>
        <p className="mt-2 text-[15px] leading-7 text-neutral-600">
          Susunan pengurus yang telah dipublikasikan pengurus RT.
        </p>
      </div>

      <div className="space-y-5">
        {groups.map((group) => (
          <article
            key={group.groupType}
            aria-labelledby={`judul-struktur-${group.groupType}`}
            className="rounded-[2rem] border border-neutral-300 bg-neutral-100 p-5 sm:p-8"
          >
            <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-b-2 border-dotted border-brand-200 pb-4">
              <h3
                id={`judul-struktur-${group.groupType}`}
                className="text-xl font-bold tracking-tight text-brand-900 sm:text-2xl"
              >
                {group.groupLabel}
              </h3>
              <div className="text-sm text-neutral-600 sm:text-right">
                <p className="font-bold text-brand-700">
                  {group.period.name}
                </p>
                <p className="mt-0.5 text-xs tabular-nums">
                  {formatDateShort(group.period.startDate)} –{" "}
                  {formatDateShort(group.period.endDate)}
                </p>
              </div>
            </div>

            <PublicStructureSnapshotView
              snapshot={{
                period: group.period,
                positions: group.positions,
              }}
            />
          </article>
        ))}
      </div>
    </section>
  );
}
