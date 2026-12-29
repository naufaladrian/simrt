import "server-only";

import { withPublicOrganization, type PublicContext } from "@/lib/public-organization";

import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { organizations } from "@/db/schema";
import type { Session } from "@/lib/session";

export type OrganizationProfile = {
  id: string;
  slug: string;
  name: string;
  rt: string;
  rw: string;
  kelurahanDesa: string | null;
  kecamatan: string | null;
  kotaKabupaten: string | null;
  address: string | null;
  description: string | null;
  rulesDraft: string;
  rulesPublished: string | null;
  rulesPublishedAt: Date | null;
};

/** Profil dan tata tertib organisasi milik sesi aktif. */
export async function getOrganizationProfile(
  session: Session,
): Promise<OrganizationProfile | null> {
  const [organization] = await getDb()
    .select({
      id: organizations.id,
      slug: organizations.slug,
      name: organizations.name,
      rt: organizations.rt,
      rw: organizations.rw,
      kelurahanDesa: organizations.kelurahanDesa,
      kecamatan: organizations.kecamatan,
      kotaKabupaten: organizations.kotaKabupaten,
      address: organizations.address,
      description: organizations.description,
      rulesDraft: organizations.rulesDraft,
      rulesPublished: organizations.rulesPublished,
      rulesPublishedAt: organizations.rulesPublishedAt,
    })
    .from(organizations)
    .where(eq(organizations.id, session.user.orgId))
    .limit(1);

  return organization ?? null;
}

export type PublicOrganizationProfile = {
  name: string;
  rt: string;
  rw: string;
  kelurahanDesa: string | null;
  kecamatan: string | null;
  kotaKabupaten: string | null;
  address: string | null;
  description: string | null;
  rules: string | null;
  rulesPublishedAt: Date | null;
};

export type PublicOrganizationProfileState =
  | { status: "empty" }
  | { status: "ambiguous" }
  | {
      status: "ready";
      organization: PublicOrganizationProfile;
    };

/**
 * Profil publik organisasi tunggal. Hanya memilih identitas, profil publik,
 * dan salinan tata tertib yang sudah dipublikasikan (draf tidak dibaca).
 */
export async function getPublicOrganizationProfile(): Promise<PublicOrganizationProfileState> {
  return withPublicOrganization(readPublicOrganizationProfile);
}

export async function readPublicOrganizationProfile({ organization }: PublicContext) {
  return { status: "ready" as const, organization };
}
