import { LeafIcon } from "@/components/layout/icons";
import { cn } from "@/components/ui/cn";
import type { PublicAnnouncement } from "../queries";
import {
  AnnouncementPoster,
  type AnnouncementOrganization,
} from "./announcement-poster";

function groupAnnouncements(
  announcements: PublicAnnouncement[],
): Array<{ label: string; items: PublicAnnouncement[] }> {
  const groups = new Map<string, PublicAnnouncement[]>();
  for (const announcement of announcements) {
    const items = groups.get(announcement.groupLabel) ?? [];
    items.push(announcement);
    groups.set(announcement.groupLabel, items);
  }
  return Array.from(groups, ([label, items]) => ({ label, items }));
}

export function PublicAnnouncements({
  organization,
  announcements,
}: {
  organization: AnnouncementOrganization;
  announcements: PublicAnnouncement[];
}) {
  const slots = groupAnnouncements(announcements);

  return (
    <section
      aria-labelledby="judul-pengumuman-warga"
      className="mt-12 sm:mt-20"
    >
      <div className="mb-7 max-w-2xl">
        <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-brand-100 px-3 py-1 text-sm font-semibold text-brand-700">
          <LeafIcon className="h-4 w-4 text-brand-600" />
          Kabar Terbaru
        </p>
        <h2
          id="judul-pengumuman-warga"
          className="text-[clamp(1.8rem,5vw,2.6rem)] font-bold leading-tight tracking-[-0.025em] text-brand-900"
        >
          Pengumuman Warga
        </h2>
        <p className="mt-2 text-[15px] leading-7 text-neutral-600">
          Poster pengumuman resmi {organization.name}.
        </p>
      </div>

      {slots.length === 0 ? (
        <div className="flex max-w-sm flex-col items-center justify-center gap-3 rounded-[1.5rem_1.5rem_5rem_1.5rem] border-2 border-dashed border-neutral-300 bg-neutral-100 px-6 py-10 text-center text-sm text-neutral-600">
          <LeafIcon className="h-8 w-8 text-brand-400" />
          <p>Belum ada pengumuman kegiatan.</p>
        </div>
      ) : (
        <div
          className={cn(
            "grid gap-8",
            slots.length > 1 && "md:grid-cols-2",
          )}
        >
          {slots.map((slot) => (
            <div key={slot.label} className="space-y-4">
              <h3 className="flex items-center gap-2 text-xl font-bold tracking-tight text-brand-900 sm:text-2xl">
                <LeafIcon className="h-5 w-5 text-brand-500" />
                {slot.label}
              </h3>
              <div className="space-y-6">
                {slot.items.map((announcement) => (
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
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
