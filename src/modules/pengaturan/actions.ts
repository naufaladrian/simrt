"use server";

import "server-only";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { organizations } from "@/db/schema";
import { secureAction } from "@/lib/action";
import type { ActionResult } from "@/lib/errors";
import {
  containsRawHtml,
  emptySettingsSchema,
  MAX_RULES_LENGTH,
  organizationProfileSchema,
  rulesDraftSchema,
} from "./validators";

const ORGANIZATION_NOT_FOUND_MESSAGE = "Profil RT tidak ditemukan.";
const RULES_EMPTY_MESSAGE =
  "Tata tertib masih kosong. Isi draf terlebih dahulu sebelum dipublikasikan.";
const RULES_NOT_PUBLISHED_MESSAGE = "Tata tertib belum dipublikasikan.";

class SettingsDomainError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "SettingsDomainError";
    this.code = code;
  }
}

function mapSettingsError(error: unknown) {
  if (error instanceof SettingsDomainError) {
    return { error: error.message, code: error.code };
  }

  return null;
}

async function revalidateAfterWrite<T>(
  result: ActionResult<T>,
): Promise<ActionResult<T>> {
  if (result.ok) {
    revalidatePath("/pengaturan");
    revalidatePath("/");
  }

  return result;
}

const saveOrganizationProfileAction = secureAction({
  kind: "write",
  module: "pengaturan",
  action: "ubah",
  schema: organizationProfileSchema,
  mapError: mapSettingsError,
  audit: {
    action: "pengaturan.profil.simpan",
    entityType: "organization",
    entityId: (row: { id: string }) => row.id,
    metadata: (row: { id: string; name: string; rt: string; rw: string }) => ({
      name: row.name,
      rt: row.rt,
      rw: row.rw,
    }),
  },
  async handler({ db, orgId, input }) {
    const [row] = await db
      .update(organizations)
      .set({
        name: input.orgName,
        rt: input.rt,
        rw: input.rw,
        kelurahanDesa: input.kelurahan ?? null,
        kecamatan: input.kecamatan ?? null,
        kotaKabupaten: input.kota ?? null,
        address: input.address ?? null,
        description: input.description ?? null,
      })
      .where(eq(organizations.id, orgId))
      .returning({
        id: organizations.id,
        name: organizations.name,
        rt: organizations.rt,
        rw: organizations.rw,
      });

    if (!row) {
      throw new SettingsDomainError(
        "NOT_FOUND",
        ORGANIZATION_NOT_FOUND_MESSAGE,
      );
    }

    return row;
  },
});

const saveRulesDraftAction = secureAction({
  kind: "write",
  module: "pengaturan",
  action: "ubah",
  schema: rulesDraftSchema,
  mapError: mapSettingsError,
  audit: {
    action: "pengaturan.tata_tertib.simpan_draf",
    entityType: "organization",
    entityId: (data: { id: string; draft: string; draftLength: number }) =>
      data.id,
    metadata: (data: { draftLength: number }) => ({
      draftLength: data.draftLength,
    }),
  },
  async handler({ db, orgId, input }) {
    const [row] = await db
      .update(organizations)
      .set({ rulesDraft: input.draft })
      .where(eq(organizations.id, orgId))
      .returning({
        id: organizations.id,
        draft: organizations.rulesDraft,
      });

    if (!row) {
      throw new SettingsDomainError(
        "NOT_FOUND",
        ORGANIZATION_NOT_FOUND_MESSAGE,
      );
    }

    return { ...row, draftLength: row.draft.length };
  },
});

type PublishedRulesData = {
  id: string;
  published: string;
  publishedAt: string;
  publishedLength: number;
};

const publishRulesAction = secureAction({
  kind: "write",
  module: "pengaturan",
  action: "publikasi",
  schema: emptySettingsSchema,
  mapError: mapSettingsError,
  audit: {
    action: "pengaturan.tata_tertib.publikasi",
    entityType: "organization",
    entityId: (data: PublishedRulesData) => data.id,
    metadata: (data: PublishedRulesData) => ({
      publishedLength: data.publishedLength,
      publishedAt: data.publishedAt,
    }),
  },
  async handler({ db, orgId }) {
    const [current] = await db
      .select({ id: organizations.id, rulesDraft: organizations.rulesDraft })
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .limit(1)
      .for("update");

    if (!current) {
      throw new SettingsDomainError(
        "NOT_FOUND",
        ORGANIZATION_NOT_FOUND_MESSAGE,
      );
    }

    const draft = current.rulesDraft.trim();

    if (draft.length === 0) {
      throw new SettingsDomainError("RULES_EMPTY", RULES_EMPTY_MESSAGE);
    }

    if (draft.length > MAX_RULES_LENGTH) {
      throw new SettingsDomainError(
        "RULES_TOO_LONG",
        `Tata tertib maksimal ${MAX_RULES_LENGTH} karakter.`,
      );
    }

    if (containsRawHtml(draft)) {
      throw new SettingsDomainError(
        "HTML_NOT_ALLOWED",
        "Tata tertib tidak boleh berisi HTML.",
      );
    }

    const publishedAt = new Date();
    await db
      .update(organizations)
      .set({ rulesPublished: draft, rulesPublishedAt: publishedAt })
      .where(eq(organizations.id, orgId));

    return {
      id: orgId,
      published: draft,
      publishedAt: publishedAt.toISOString(),
      publishedLength: draft.length,
    };
  },
});

const unpublishRulesAction = secureAction({
  kind: "write",
  module: "pengaturan",
  action: "publikasi",
  schema: emptySettingsSchema,
  mapError: mapSettingsError,
  audit: {
    action: "pengaturan.tata_tertib.tarik_publikasi",
    entityType: "organization",
    entityId: (data: { id: string }) => data.id,
  },
  async handler({ db, orgId }) {
    const [current] = await db
      .select({ id: organizations.id, rulesPublished: organizations.rulesPublished })
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .limit(1)
      .for("update");

    if (!current) {
      throw new SettingsDomainError(
        "NOT_FOUND",
        ORGANIZATION_NOT_FOUND_MESSAGE,
      );
    }

    if (current.rulesPublished === null) {
      throw new SettingsDomainError(
        "NOT_PUBLISHED",
        RULES_NOT_PUBLISHED_MESSAGE,
      );
    }

    await db
      .update(organizations)
      .set({ rulesPublished: null, rulesPublishedAt: null })
      .where(eq(organizations.id, orgId));

    return { id: orgId };
  },
});

export async function saveOrganizationProfile(input: unknown) {
  return revalidateAfterWrite(await saveOrganizationProfileAction(input));
}

export async function saveRulesDraft(input: unknown) {
  return revalidateAfterWrite(await saveRulesDraftAction(input));
}

export async function publishRules(input: unknown) {
  return revalidateAfterWrite(await publishRulesAction(input));
}

export async function unpublishRules(input: unknown) {
  return revalidateAfterWrite(await unpublishRulesAction(input));
}
