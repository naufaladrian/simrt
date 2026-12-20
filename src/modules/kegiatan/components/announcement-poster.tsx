import { LeafIcon } from "@/components/layout/icons";
import { cn } from "@/components/ui/cn";
import { formatActivitySchedule } from "../time";

export type AnnouncementOrganization = {
  name: string;
  rt: string;
  rw: string;
  kelurahanDesa?: string | null;
  kecamatan?: string | null;
  kotaKabupaten?: string | null;
};

export type AnnouncementPosterProps = {
  organization: AnnouncementOrganization;
  groupLabel: string;
  title: string;
  description: string;
  location: string;
  startsAt: Date | string;
  endsAt: Date | string;
  className?: string;
};

function getOrganizationLocation(
  organization: AnnouncementOrganization,
): string {
  return [
    organization.kelurahanDesa,
    organization.kecamatan,
    organization.kotaKabupaten,
  ]
    .filter(Boolean)
    .join(", ");
}

export function AnnouncementPoster({
  organization,
  groupLabel,
  title,
  description,
  location,
  startsAt,
  endsAt,
  className,
}: AnnouncementPosterProps) {
  const organizationLocation = getOrganizationLocation(organization);

  return (
    <article
      className={cn(
        "relative flex min-h-[27rem] w-full flex-col justify-between overflow-hidden rounded-[1.5rem_1.5rem_5rem_1.5rem] p-6 text-center text-brand-50 shadow-lg shadow-brand-900/30 sm:max-w-[calc(50%-0.75rem)] sm:p-7",
        className,
      )}
      style={{
        backgroundImage:
          "linear-gradient(165deg, var(--color-brand-700), var(--color-brand-900))",
      }}
    >
      <LeafIcon
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-8 -right-10 h-44 w-44 -rotate-[20deg] text-brand-400/20"
      />

      <div className="relative">
        <p className="text-xl font-bold leading-tight tracking-tight text-white wrap-anywhere">
          {organization.name}
        </p>
        <p className="mt-0.5 text-sm text-brand-200">
          RT {organization.rt} / RW {organization.rw}
        </p>
      </div>

      <div className="relative py-6">
        <p className="text-sm font-semibold text-brand-200">{groupLabel}</p>
        <p className="mt-1 text-base font-bold text-brand-100">Pengumuman</p>
        <h3 className="mt-1 text-4xl font-bold leading-[1.05] tracking-tight text-white wrap-anywhere">
          {title}
        </h3>
        <p className="mt-4 font-medium text-brand-50 wrap-anywhere">
          {formatActivitySchedule(startsAt, endsAt)}
        </p>
        <p className="mt-4 border-t border-brand-200/25 pt-4 text-[15px] font-semibold leading-7 text-brand-100 whitespace-pre-line wrap-anywhere">
          {description}
        </p>
      </div>

      <div className="relative">
        <p className="rounded-full bg-white/10 px-4 py-2 text-sm text-brand-50 wrap-anywhere">
          Lokasi: {location}
        </p>
        {organizationLocation ? (
          <p className="mt-2 text-xs text-brand-200">
            {organizationLocation}
          </p>
        ) : null}
      </div>
    </article>
  );
}
