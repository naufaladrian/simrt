import "server-only";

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
  const db = getDb();

  return db.transaction(
    async (tx) => {
      const rows = await tx
        .select({
          name: organizations.name,
          rt: organizations.rt,
          rw: organizations.rw,
          kelurahanDesa: organizations.kelurahanDesa,
          kecamatan: organizations.kecamatan,
          kotaKabupaten: organizations.kotaKabupaten,
          address: organizations.address,
          description: organizations.description,
          rules: organizations.rulesPublished,
          rulesPublishedAt: organizations.rulesPublishedAt,
        })
        .from(organizations)
        .limit(2);

      if (rows.length === 0) {
        return { status: "empty" as const };
      }

      if (rows.length > 1) {
        return { status: "ambiguous" as const };
      }

      return { status: "ready" as const, organization: rows[0] };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
