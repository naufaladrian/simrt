import type { Metadata } from "next";

import { loadCashPage } from "@/modules/keuangan/cash-page-data";
import { CashPageView } from "@/modules/keuangan/components/cash-page-view";

export const metadata: Metadata = { title: "Keuangan" };

export default async function KeuanganPage({
  searchParams,
}: PageProps<"/keuangan">) {
  const data = await loadCashPage(await searchParams);
  return <CashPageView data={data} />;
}
