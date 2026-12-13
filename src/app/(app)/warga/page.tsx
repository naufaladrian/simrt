import type { Metadata } from "next";

import { UsersIcon } from "@/components/layout/icons";
import { ModulePlaceholder } from "@/components/layout/module-placeholder";

export const metadata: Metadata = {
  title: "Warga",
};

export default function WargaPage() {
  return (
    <ModulePlaceholder
      title="Warga"
      description="Data warga, kartu keluarga, dan status kependudukan."
      icon={<UsersIcon className="h-6 w-6" />}
    />
  );
}
