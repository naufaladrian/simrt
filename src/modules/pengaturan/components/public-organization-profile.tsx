import type { ReactNode } from "react";

import { LeafIcon } from "@/components/layout/icons";
import { formatDateTime } from "@/lib/format";
import { splitPlainTextParagraphs } from "../plain-text";
import type { PublicOrganizationProfile } from "../queries";

function SectionTag({ children }: { children: ReactNode }) {
  return (
    <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-brand-100 px-3 py-1 text-sm font-semibold text-brand-700">
      <LeafIcon className="h-4 w-4 text-brand-600" />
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
  const hasRules = rulesParagraphs.length > 0;

  if (!hasProfileDetails && !hasRules) {
    return null;
  }

  return (
    <>
      {hasProfileDetails ? (
        <section aria-labelledby="judul-profil-rt" className="mt-12 sm:mt-20">
          <div className="mb-7 max-w-2xl">
            <SectionTag>Tentang Kami</SectionTag>
            <h2
              id="judul-profil-rt"
              className="text-[clamp(1.6rem,4vw,2.25rem)] font-bold leading-tight tracking-tight text-brand-900"
            >
              Profil RT
            </h2>
          </div>

          <div className="max-w-3xl rounded-[1.75rem] border border-brand-200 bg-brand-50 p-5 sm:p-8">
            {descriptionParagraphs.length > 0 ? (
              <div className="space-y-3 text-[15px] leading-7 text-neutral-700 sm:text-base">
                {descriptionParagraphs.map((paragraph, index) => (
                  <p key={`${index}-${paragraph.slice(0, 24)}`}>{paragraph}</p>
                ))}
              </div>
            ) : null}

            {address.length > 0 ? (
              <div
                className={
                  descriptionParagraphs.length > 0
                    ? "mt-4 border-t border-brand-200 pt-4"
                    : undefined
                }
              >
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">
                  Alamat
                </p>
                <p className="mt-1 text-[15px] leading-7 text-neutral-700 whitespace-pre-line sm:text-base">
                  {address}
                </p>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {hasRules ? (
        <section aria-labelledby="judul-tata-tertib" className="mt-12 sm:mt-20">
          <div className="mb-7 max-w-2xl">
            <SectionTag>Kesepakatan Warga</SectionTag>
            <h2
              id="judul-tata-tertib"
              className="text-[clamp(1.6rem,4vw,2.25rem)] font-bold leading-tight tracking-tight text-brand-900"
            >
              Tata Tertib
            </h2>
            {profile.rulesPublishedAt ? (
              <p className="mt-2 text-[15px] leading-7 text-neutral-600">
                Dipublikasikan {formatDateTime(profile.rulesPublishedAt)}
              </p>
            ) : null}
          </div>

          <ul className="list-none space-y-4 p-0">
            {rulesParagraphs.map((paragraph, index) => (
              <li
                key={`${index}-${paragraph.slice(0, 24)}`}
                className="relative rounded-[1.5rem] rounded-bl-[0.5rem] border border-brand-200 bg-brand-50 py-5 pl-[4.4rem] pr-5 text-[15px] leading-7 text-neutral-700 sm:pl-20 sm:pr-7 sm:text-base"
              >
                <span
                  aria-hidden="true"
                  className="absolute left-4 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-[60%_40%_55%_45%/45%_55%_45%_55%] bg-brand-700 text-white sm:left-5 sm:h-10 sm:w-10"
                >
                  <LeafIcon className="h-4 w-4" />
                </span>
                <p>{paragraph}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
