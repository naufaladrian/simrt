import type { Metadata } from "next";

import { ImagesIcon } from "@/components/layout/icons";
import { ModulePlaceholder } from "@/components/layout/module-placeholder";

export const metadata: Metadata = {
  title: "Dokumentasi",
};

export default function DokumentasiPage() {
  return (
    <ModulePlaceholder
      title="Dokumentasi"
      description="Galeri foto dan dokumen kegiatan RT/RW."
      icon={<ImagesIcon className="h-6 w-6" />}
    />
  );
}
