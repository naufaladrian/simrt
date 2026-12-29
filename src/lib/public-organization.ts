import "server-only";

import { getDb, type DbTransaction } from "@/db";
import { organizations } from "@/db/schema";

const publicFields = {
  id: organizations.id,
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
};

function readOrganizations(tx: DbTransaction) {
  return tx.select(publicFields).from(organizations).limit(2);
}

export type PublicContext = {
  tx: DbTransaction;
  orgId: string;
  organization: Omit<Awaited<ReturnType<typeof readOrganizations>>[number], "id">;
};

// Semua bagian portal harus membaca organisasi yang sama dalam satu snapshot.
export async function withPublicOrganization<T>(read: (context: PublicContext) => Promise<T>) {
  return getDb().transaction(async (tx) => {
    const rows = await readOrganizations(tx);
    if (!rows.length) return { status: "empty" as const };
    if (rows.length > 1) return { status: "ambiguous" as const };
    const { id: orgId, ...organization } = rows[0];
    return read({ tx, orgId, organization });
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}
