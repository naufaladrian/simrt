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
        "overflow-hidden rounded-lg border border-t-2 border-neutral-200 border-t-brand-700 bg-white",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-6">
        <div className="min-w-0">
          <p className="text-sm font-bold leading-tight tracking-tight text-neutral-900 wrap-anywhere">
            {organization.name}
          </p>
          <p className="mt-0.5 text-xs text-neutral-500">
            RT {organization.rt} / RW {organization.rw}
          </p>
        </div>
        <p className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-700">
          {groupLabel}
        </p>
      </div>

      <div className="px-5 pb-5 pt-4 sm:px-6 sm:pb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-700">
          Pengumuman
        </p>

        <h3 className="mt-2 text-xl font-bold leading-snug tracking-tight text-neutral-900 wrap-anywhere">
          {title}
        </h3>

        <div className="mt-4 space-y-1.5 border-t border-neutral-200 pt-4 text-sm">
          <p className="font-semibold text-neutral-900">
            {formatActivitySchedule(startsAt, endsAt)}
          </p>
          <p className="text-neutral-600 wrap-anywhere">Lokasi: {location}</p>
        </div>

        <p className="mt-4 text-[15px] leading-7 text-neutral-700 whitespace-pre-line wrap-anywhere">
          {description}
        </p>

        {organizationLocation ? (
          <p className="mt-5 border-t border-neutral-100 pt-3 text-xs text-neutral-500">
            {organizationLocation}
          </p>
        ) : null}
      </div>
    </article>
  );
}
