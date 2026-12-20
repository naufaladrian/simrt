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
import { PublicOrganizationProfile } from "@/modules/pengaturan/components/public-organization-profile";
import {
  getPublicOrganizationProfile,
  type PublicOrganizationProfile as PublicOrganizationProfileData,
} from "@/modules/pengaturan/queries";
import { PublicStructureSection } from "@/modules/struktur/components/public-structure-section";
import {
  getPublicStructurePublications,
  type PublicGroupStructure,
} from "@/modules/struktur/queries";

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
  let readyProfile: PublicOrganizationProfileData | null = null;
  let readyStructure: PublicGroupStructure[] | null = null;

  try {
    const [cashState, announcementState, profileState, structureState] =
      await Promise.all([
        getPublicCashPortal(),
        getPublicAnnouncements(),
        getPublicOrganizationProfile(),
        getPublicStructurePublications(),
      ]);

    if (
      cashState.status === "empty" ||
      announcementState.status === "empty" ||
      profileState.status === "empty" ||
      structureState.status === "empty"
    ) {
      state = { status: "empty" };
    } else if (
      cashState.status === "ambiguous" ||
      announcementState.status === "ambiguous" ||
      profileState.status === "ambiguous" ||
      structureState.status === "ambiguous"
    ) {
      state = { status: "ambiguous" };
    } else {
      state = cashState;
      readyAnnouncements = {
        organization: cashState.organization,
        announcements: announcementState.announcements,
      };
      readyProfile = profileState.organization;
      readyStructure = structureState.groups;
    }
  } catch (error) {
    console.error(
      "Gagal memuat halaman publik:",
      error instanceof Error ? error.name : "UnknownError",
    );
    state = { status: "error" };
  }

  const profile: ReactNode = readyProfile ? (
    <PublicOrganizationProfile profile={readyProfile} />
  ) : null;

  const announcements: ReactNode = readyAnnouncements ? (
    <PublicAnnouncements
      organization={readyAnnouncements.organization}
      announcements={readyAnnouncements.announcements}
    />
  ) : null;

  const structure: ReactNode =
    readyStructure && readyStructure.length > 0 ? (
      <PublicStructureSection groups={readyStructure} />
    ) : null;

  return (
    <PublicPortal
      state={state}
      profile={profile}
      structure={structure}
      announcements={announcements}
    />
  );
}
