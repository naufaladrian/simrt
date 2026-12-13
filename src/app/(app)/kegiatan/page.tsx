import type { Metadata } from "next";

import { CalendarIcon } from "@/components/layout/icons";
import { ModulePlaceholder } from "@/components/layout/module-placeholder";

export const metadata: Metadata = {
  title: "Kegiatan",
};

export default function KegiatanPage() {
  return (
    <ModulePlaceholder
      title="Kegiatan"
      description="Jadwal, agenda, dan pengumuman kegiatan warga."
      icon={<CalendarIcon className="h-6 w-6" />}
    />
  );
}
