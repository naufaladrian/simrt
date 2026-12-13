import type { Metadata } from "next";

import { SettingsIcon } from "@/components/layout/icons";
import { ModulePlaceholder } from "@/components/layout/module-placeholder";

export const metadata: Metadata = {
  title: "Pengaturan",
};

export default function PengaturanPage() {
  return (
    <ModulePlaceholder
      title="Pengaturan"
      description="Profil RT, halaman publik, dan hak akses pengurus."
      icon={<SettingsIcon className="h-6 w-6" />}
    />
  );
}
