import type { Metadata } from "next";

import { HierarchyIcon } from "@/components/layout/icons";
import { ModulePlaceholder } from "@/components/layout/module-placeholder";

export const metadata: Metadata = {
  title: "Struktur",
};

export default function StrukturPage() {
  return (
    <ModulePlaceholder
      title="Struktur"
      description="Susunan pengurus, jabatan, dan periode kepengurusan."
      icon={<HierarchyIcon className="h-6 w-6" />}
    />
  );
}
