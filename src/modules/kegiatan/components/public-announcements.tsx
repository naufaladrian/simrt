import { CalendarIcon } from "@/components/layout/icons";
import { cn } from "@/components/ui/cn";
import type { PublicAnnouncement } from "../queries";
import {
  AnnouncementPoster,
  type AnnouncementOrganization,
} from "./announcement-poster";

export function PublicAnnouncements({
  organization,
  announcements,
}: {
  organization: AnnouncementOrganization;
  announcements: PublicAnnouncement[];
}) {
  return (
    <section
      aria-labelledby="judul-pengumuman-warga"
      className="mt-8 space-y-4"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-brand-100 text-brand-700"
        >
          <CalendarIcon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-700">
            Kabar terbaru
          </p>
          <h2
            id="judul-pengumuman-warga"
            className="mt-0.5 text-2xl font-bold tracking-tight text-neutral-900"
          >
            Pengumuman Warga
          </h2>
          <p className="mt-1 text-sm leading-6 text-neutral-600">
            Poster pengumuman resmi {organization.name}.
          </p>
        </div>
      </div>

      {announcements.length === 0 ? (
        <p className="rounded-md border border-neutral-200 bg-white p-5 text-sm text-neutral-600">
          Belum ada pengumuman kegiatan.
        </p>
      ) : (
        <div
          className={cn(
            "grid items-start gap-4",
            announcements.length > 1 && "md:grid-cols-2",
          )}
        >
          {announcements.map((announcement) => (
            <AnnouncementPoster
              key={announcement.id}
              organization={organization}
              groupLabel={announcement.groupLabel}
              title={announcement.title}
              description={announcement.description}
              location={announcement.location}
              startsAt={announcement.startsAt}
              endsAt={announcement.endsAt}
            />
          ))}
        </div>
      )}
    </section>
  );
}
