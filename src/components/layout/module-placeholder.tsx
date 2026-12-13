import type { ReactNode } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "./page-header";

export type ModulePlaceholderProps = {
  title: string;
  description: string;
  icon: ReactNode;
};

export function ModulePlaceholder({
  title,
  description,
  icon,
}: ModulePlaceholderProps) {
  return (
    <div>
      <PageHeader title={title} description={description} />
      <div className="mt-6">
        <EmptyState
          icon={icon}
          title="Modul ini belum aktif"
          description="Fondasi antarmuka sudah siap. Konten dan aksi modul akan ditambahkan pada tahap berikutnya."
        />
      </div>
    </div>
  );
}
