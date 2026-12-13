import type { Metadata } from "next";

import { WalletIcon } from "@/components/layout/icons";
import { ModulePlaceholder } from "@/components/layout/module-placeholder";

export const metadata: Metadata = {
  title: "Keuangan",
};

export default function KeuanganPage() {
  return (
    <ModulePlaceholder
      title="Keuangan"
      description="Pencatatan kas, iuran, pemasukan, dan pengeluaran RT."
      icon={<WalletIcon className="h-6 w-6" />}
    />
  );
}
