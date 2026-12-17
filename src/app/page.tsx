import type { Metadata } from "next";
import { connection } from "next/server";

import {
  PublicPortal,
  type PublicPortalState,
} from "@/modules/keuangan/components/public-cash-portal";
import { getPublicCashPortal } from "@/modules/keuangan/queries";

export const metadata: Metadata = {
  title: "Halaman Publik",
};

export const instant = false;

export default async function PublicHomePage() {
  await connection();
  let state: PublicPortalState;

  try {
    state = await getPublicCashPortal();
  } catch (error) {
    console.error(
      "Gagal memuat halaman publik:",
      error instanceof Error ? error.name : "UnknownError",
    );
    state = { status: "error" };
  }

  return <PublicPortal state={state} />;
}
