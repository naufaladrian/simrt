import type { ReactNode } from "react";

import { formatDateTime } from "@/lib/format";
import { splitPlainTextParagraphs } from "../plain-text";
import type { PublicOrganizationProfile } from "../queries";

function Kicker({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-700">
      <span aria-hidden="true" className="h-px w-5 bg-brand-600" />
      {children}
    </p>
  );
}

/**
 * Menampilkan profil publik dan tata tertib terpublikasi. Teks selalu
 * dirender sebagai teks React biasa (tanpa HTML mentah).
 */
export function PublicOrganizationProfile({
  profile,
}: {
  profile: PublicOrganizationProfile;
}) {
  const description = profile.description?.trim() ?? "";
  const address = profile.address?.trim() ?? "";
  const rules = profile.rules?.trim() ?? "";
  const descriptionParagraphs = splitPlainTextParagraphs(description);
  const rulesParagraphs = splitPlainTextParagraphs(rules);
  const hasProfileDetails = descriptionParagraphs.length > 0 || address.length > 0;

  if (!hasProfileDetails && rulesParagraphs.length === 0) {
    return null;
  }

  return (
    <>
      {hasProfileDetails ? (
        <section aria-labelledby="judul-profil-rt" className="mt-12 sm:mt-16">
          <div className="border-b border-neutral-200 pb-5">
            <Kicker>Tentang kami</Kicker>
            <h2
              id="judul-profil-rt"
              className="mt-2 text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl"
            >
              Profil RT
            </h2>
          </div>

          {descriptionParagraphs.length > 0 ? (
            <div className="mt-5 max-w-3xl space-y-3 text-[15px] leading-7 text-neutral-700 sm:text-base">
              {descriptionParagraphs.map((paragraph, index) => (
                <p key={`${index}-${paragraph.slice(0, 24)}`}>{paragraph}</p>
              ))}
            </div>
          ) : null}

          {address.length > 0 ? (
            <div className="mt-6 flex max-w-3xl flex-col gap-1 border-t border-neutral-200 pt-4 sm:flex-row sm:gap-6">
              <p className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500 sm:w-24 sm:pt-1">
                Alamat
              </p>
              <p className="text-[15px] leading-7 text-neutral-700 whitespace-pre-line sm:text-base">
                {address}
              </p>
            </div>
          ) : null}
        </section>
      ) : null}

      {rulesParagraphs.length > 0 ? (
        <section aria-labelledby="judul-tata-tertib" className="mt-12 sm:mt-16">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-neutral-200 pb-5">
            <div>
              <Kicker>Kesepakatan warga</Kicker>
              <h2
                id="judul-tata-tertib"
                className="mt-2 text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl"
              >
                Tata Tertib
              </h2>
            </div>
            {profile.rulesPublishedAt ? (
              <p className="pb-0.5 text-xs text-neutral-500">
                Dipublikasikan {formatDateTime(profile.rulesPublishedAt)}
              </p>
            ) : null}
          </div>

          <div className="mt-5 max-w-3xl space-y-3 border-l-2 border-brand-200 pl-4 text-[15px] leading-7 text-neutral-700 sm:pl-5 sm:text-base">
            {rulesParagraphs.map((paragraph, index) => (
              <p key={`${index}-${paragraph.slice(0, 24)}`}>{paragraph}</p>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
