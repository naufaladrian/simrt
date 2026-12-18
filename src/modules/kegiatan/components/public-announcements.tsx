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
      <div>
        <h2
          id="judul-pengumuman-warga"
          className="text-2xl font-bold text-neutral-900"
        >
          Pengumuman Warga
        </h2>
        <p className="mt-1 text-sm leading-6 text-neutral-600">
          Poster pengumuman resmi {organization.name}.
        </p>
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
