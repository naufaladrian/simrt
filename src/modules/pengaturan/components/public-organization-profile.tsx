import { formatDateTime } from "@/lib/format";
import { splitPlainTextParagraphs } from "../plain-text";
import type { PublicOrganizationProfile } from "../queries";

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
          className="mt-8 rounded-lg border border-neutral-200 bg-white p-5 sm:p-6"
        >
          <h2
            id="judul-profil-rt"
            className="text-2xl font-bold text-neutral-900"
          >
            Profil RT
          </h2>

          {descriptionParagraphs.length > 0 ? (
            <div className="mt-3 space-y-2 text-sm leading-6 text-neutral-700 sm:text-base">
              {descriptionParagraphs.map((paragraph, index) => (
                <p key={`${index}-${paragraph.slice(0, 24)}`}>{paragraph}</p>
              ))}
            </div>
          ) : null}

          {address.length > 0 ? (
            <p className="mt-4 text-sm leading-6 text-neutral-700 sm:text-base">
              <span className="font-semibold text-neutral-900">Alamat:</span>{" "}
              <span className="whitespace-pre-line">{address}</span>
            </p>
          ) : null}
        </section>
      ) : null}

      {rulesParagraphs.length > 0 ? (
        <section
          aria-labelledby="judul-tata-tertib"
          className="mt-8 rounded-lg border border-neutral-200 bg-white p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2
              id="judul-tata-tertib"
              className="text-2xl font-bold text-neutral-900"
            >
              Tata Tertib
            </h2>
            {profile.rulesPublishedAt ? (
              <p className="text-xs text-neutral-500">
                Dipublikasikan {formatDateTime(profile.rulesPublishedAt)}
              </p>
            ) : null}
          </div>

          <div className="mt-3 space-y-2.5 text-sm leading-6 text-neutral-700 sm:text-base">
            {rulesParagraphs.map((paragraph, index) => (
              <p key={`${index}-${paragraph.slice(0, 24)}`}>{paragraph}</p>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
