import type { Metadata } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";

import {
  PublicPortal,
  type PublicPortalState,
} from "@/modules/keuangan/components/public-cash-portal";
import {
  getPublicCashPortal,
  type PublicOrganizationIdentity,
} from "@/modules/keuangan/queries";
import { PublicAnnouncements } from "@/modules/kegiatan/components/public-announcements";
import {
  getPublicAnnouncements,
  type PublicAnnouncement,
} from "@/modules/kegiatan/queries";

export const metadata: Metadata = {
  title: "Halaman Publik",
};

export const instant = false;

type ReadyAnnouncements = {
  organization: PublicOrganizationIdentity;
  announcements: PublicAnnouncement[];
};

export default async function PublicHomePage() {
  await connection();
  let state: PublicPortalState;
  let readyAnnouncements: ReadyAnnouncements | null = null;

  try {
    const [cashState, announcementState] = await Promise.all([
      getPublicCashPortal(),
      getPublicAnnouncements(),
    ]);

    if (
      cashState.status === "empty" ||
      announcementState.status === "empty"
    ) {
      state = { status: "empty" };
    } else if (
      cashState.status === "ambiguous" ||
      announcementState.status === "ambiguous"
    ) {
      state = { status: "ambiguous" };
    } else {
      state = cashState;
      readyAnnouncements = {
        organization: cashState.organization,
        announcements: announcementState.announcements,
      };
    }
  } catch (error) {
    console.error(
      "Gagal memuat halaman publik:",
      error instanceof Error ? error.name : "UnknownError",
    );
    state = { status: "error" };
  }

  const announcements: ReactNode = readyAnnouncements ? (
    <PublicAnnouncements
      organization={readyAnnouncements.organization}
      announcements={readyAnnouncements.announcements}
    />
  ) : null;

  return <PublicPortal state={state} announcements={announcements} />;
}
