import type { ReactNode } from "react";

import { HomeIcon, ShieldCheckIcon } from "@/components/layout/icons";
import { formatDateTime } from "@/lib/format";
import { splitPlainTextParagraphs } from "../plain-text";
import type { PublicOrganizationProfile } from "../queries";

function SectionHeading({
  id,
  icon,
  kicker,
  title,
}: {
  id: string;
  icon: ReactNode;
  kicker: string;
  title: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-brand-100 text-brand-700"
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-700">
          {kicker}
        </p>
        <h2
          id={id}
          className="mt-0.5 text-2xl font-bold tracking-tight text-neutral-900"
        >
          {title}
        </h2>
      </div>
    </div>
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
        <section
          aria-labelledby="judul-profil-rt"
          className="mt-8 rounded-lg border border-neutral-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <SectionHeading
            id="judul-profil-rt"
            icon={<HomeIcon className="h-5 w-5" />}
            kicker="Tentang kami"
            title="Profil RT"
          />

          {descriptionParagraphs.length > 0 ? (
            <div className="mt-4 space-y-2 text-sm leading-6 text-neutral-700 sm:text-base">
              {descriptionParagraphs.map((paragraph, index) => (
                <p key={`${index}-${paragraph.slice(0, 24)}`}>{paragraph}</p>
              ))}
            </div>
          ) : null}

          {address.length > 0 ? (
            <div className="mt-4 rounded-md border border-neutral-200 bg-neutral-50 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
                Alamat
              </p>
              <p className="mt-1 text-sm leading-6 text-neutral-700 whitespace-pre-line sm:text-base">
                {address}
              </p>
            </div>
          ) : null}
        </section>
      ) : null}

      {rulesParagraphs.length > 0 ? (
        <section
          aria-labelledby="judul-tata-tertib"
          className="mt-8 rounded-lg border border-neutral-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <SectionHeading
              id="judul-tata-tertib"
              icon={<ShieldCheckIcon className="h-5 w-5" />}
              kicker="Kesepakatan warga"
              title="Tata Tertib"
            />
            {profile.rulesPublishedAt ? (
              <p className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-medium text-neutral-600">
                Dipublikasikan {formatDateTime(profile.rulesPublishedAt)}
              </p>
            ) : null}
          </div>

          <div className="mt-4 space-y-2.5 rounded-md border-l-2 border-brand-200 bg-neutral-50 px-4 py-3 text-sm leading-6 text-neutral-700 sm:text-base">
            {rulesParagraphs.map((paragraph, index) => (
              <p key={`${index}-${paragraph.slice(0, 24)}`}>{paragraph}</p>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
