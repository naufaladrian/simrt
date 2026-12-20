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
      className="mt-12 sm:mt-16"
    >
      <div className="border-b border-neutral-200 pb-5">
        <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-700">
          <span aria-hidden="true" className="h-px w-5 bg-brand-600" />
          Kabar terbaru
        </p>
        <h2
          id="judul-pengumuman-warga"
          className="mt-2 text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl"
        >
          Pengumuman Warga
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600">
          Poster pengumuman resmi {organization.name}.
        </p>
      </div>

      {announcements.length === 0 ? (
        <p className="mt-6 text-sm leading-6 text-neutral-600">
          Belum ada pengumuman kegiatan.
        </p>
      ) : (
        <div
          className={cn(
            "mt-6 grid items-start gap-5",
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
