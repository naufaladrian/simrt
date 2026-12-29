import { withPublicOrganization } from "@/lib/public-organization";
import type { Metadata } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";

import {
  PublicPortal,
  type PublicPortalState,
} from "@/modules/keuangan/components/public-cash-portal";
import {
  readPublicCashPortal,
  type PublicOrganizationIdentity,
} from "@/modules/keuangan/queries";
import { PublicAnnouncements } from "@/modules/kegiatan/components/public-announcements";
import {
  readPublicAnnouncements,
  type PublicAnnouncement,
} from "@/modules/kegiatan/queries";
import { PublicOrganizationProfile } from "@/modules/pengaturan/components/public-organization-profile";
import {
  readPublicOrganizationProfile,
  type PublicOrganizationProfile as PublicOrganizationProfileData,
} from "@/modules/pengaturan/queries";
import { PublicStructureSection } from "@/modules/struktur/components/public-structure-section";
import {
  readPublicStructurePublications,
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
    const portal = await withPublicOrganization(async (context) => ({
      status: "ready" as const,
      cash: await readPublicCashPortal(context),
      announcements: await readPublicAnnouncements(context),
      profile: await readPublicOrganizationProfile(context),
      structure: await readPublicStructurePublications(context),
    }));

    if (portal.status === "ready") {
      state = portal.cash;
      readyAnnouncements = {
        organization: portal.cash.organization,
        announcements: portal.announcements.announcements,
      };
      readyProfile = portal.profile.organization;
      readyStructure = portal.structure.groups;
    } else {
      state = portal;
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
