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

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = words
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");

  return initials || "RT";
}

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
  const initials = getInitials(organization.name);

  return (
    <article
      className={cn(
        "overflow-hidden rounded-lg border border-brand-200 border-t-4 border-t-brand-600 bg-white p-5 shadow-sm transition-shadow hover:shadow-md sm:p-6",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-700 text-sm font-bold text-white"
            aria-hidden="true"
          >
            {initials}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold leading-tight text-neutral-900 wrap-anywhere">
              {organization.name}
            </p>
            <p className="mt-0.5 text-xs text-neutral-600">
              RT {organization.rt} / RW {organization.rw}
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-brand-100 px-2.5 py-1 text-xs font-semibold text-brand-900">
          {groupLabel}
        </span>
      </div>

      <span className="mt-5 inline-block rounded-full bg-brand-700 px-3 py-1 text-[11px] font-bold tracking-[0.18em] text-white uppercase">
        Pengumuman
      </span>

      <h3 className="mt-3 text-xl font-bold leading-tight text-neutral-900 wrap-anywhere">
        {title}
      </h3>

      <div className="mt-4 rounded-md bg-brand-50 px-4 py-3">
        <p className="text-sm font-bold text-neutral-900">
          {formatActivitySchedule(startsAt, endsAt)}
        </p>
        <p className="mt-1 text-sm text-neutral-600 wrap-anywhere">
          Lokasi: {location}
        </p>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-neutral-700 whitespace-pre-line wrap-anywhere">
        {description}
      </p>

      {organizationLocation ? (
        <p className="mt-5 border-t border-brand-100 pt-3 text-xs text-neutral-500">
          {organizationLocation}
        </p>
      ) : null}
    </article>
  );
}
