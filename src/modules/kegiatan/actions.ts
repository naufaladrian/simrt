"use server";

import "server-only";

import { eq, isNotNull, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { activities } from "@/db/schema";
import { secureAction } from "@/lib/action";
import type { ActionResult } from "@/lib/errors";
import { can, getSessionPermissions } from "@/lib/permissions";
import { groupScoped } from "@/lib/scope";
import {
  activityFormSchema,
  activityIdSchema,
  archiveActivitySchema,
  updateActivitySchema,
} from "./validators";

type ActivityIdRow = { id: string };

class DomainError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "DomainError";
    this.code = code;
  }
}

function mapDomainError(error: unknown) {
  if (error instanceof DomainError) {
    return { error: error.message, code: error.code };
  }

  return null;
}

const NOT_FOUND_MESSAGE = "Kegiatan tidak ditemukan.";

async function revalidateAfterWrite<T>(
  result: ActionResult<T>,
): Promise<ActionResult<T>> {
  if (result.ok) {
    revalidatePath("/kegiatan");
    revalidatePath("/beranda");
    revalidatePath("/");
  }

  return result;
}

const createActivityAction = secureAction({
  kind: "write",
  module: "kegiatan",
  action: "tambah",
  schema: activityFormSchema,
  mapError: mapDomainError,
  audit: {
    action: "kegiatan.tambah",
    entityType: "kegiatan",
    entityId: (row: ActivityIdRow) => row.id,
  },
  async handler({ db, orgId, groupId, session, input }) {
    const scope = groupScoped(orgId, groupId);
    const [row] = await db
      .insert(activities)
      .values(
        scope.values(activities, {
          title: input.title,
          description: input.description,
          location: input.location,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          createdBy: session.user.id,
        }),
      )
      .returning({ id: activities.id });

    return row;
  },
});

const updateActivityAction = secureAction({
  kind: "write",
  module: "kegiatan",
  action: "ubah",
  schema: updateActivitySchema,
  mapError: mapDomainError,
  audit: {
    action: "kegiatan.ubah",
    entityType: "kegiatan",
    entityId: (row: ActivityIdRow) => row.id,
  },
  async handler({ db, orgId, groupId, session, input }) {
    const scope = groupScoped(orgId, groupId);
    const { id, ...fields } = input;
    const [existing] = await db
      .select({
        id: activities.id,
        publishedAt: activities.publishedAt,
      })
      .from(activities)
      .where(
        scope.where(activities, eq(activities.id, id), isNull(activities.archivedAt)),
      )
      .limit(1)
      .for("update");

    if (!existing) {
      throw new DomainError("NOT_FOUND", NOT_FOUND_MESSAGE);
    }

    if (existing.publishedAt) {
      const permissions = await getSessionPermissions(session);

      if (!permissions || !can(permissions, "kegiatan", "publikasi")) {
        throw new DomainError(
          "PUBLISHED_LOCKED",
          "Kegiatan yang sudah dipublikasikan tidak dapat diubah tanpa izin publikasi. Batalkan publikasi terlebih dahulu.",
        );
      }
    }

    const [row] = await db
      .update(activities)
      .set({ ...fields, updatedAt: new Date() })
      .where(scope.where(activities, eq(activities.id, existing.id)))
      .returning({ id: activities.id });

    return row;
  },
});

const publishActivityAction = secureAction({
  kind: "write",
  module: "kegiatan",
  action: "publikasi",
  schema: activityIdSchema,
  mapError: mapDomainError,
  audit: {
    action: "kegiatan.publikasi",
    entityType: "kegiatan",
    entityId: (row: ActivityIdRow) => row.id,
  },
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const now = new Date();
    const [row] = await db
      .update(activities)
      .set({ publishedAt: now, updatedAt: now })
      .where(
        scope.where(
          activities,
          eq(activities.id, input.id),
          isNull(activities.archivedAt),
          isNull(activities.publishedAt),
        ),
      )
      .returning({ id: activities.id });

    if (!row) {
      throw new DomainError("NOT_FOUND", NOT_FOUND_MESSAGE);
    }

    return row;
  },
});

const unpublishActivityAction = secureAction({
  kind: "write",
  module: "kegiatan",
  action: "publikasi",
  schema: activityIdSchema,
  mapError: mapDomainError,
  audit: {
    action: "kegiatan.batal_publikasi",
    entityType: "kegiatan",
    entityId: (row: ActivityIdRow) => row.id,
  },
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const [row] = await db
      .update(activities)
      .set({ publishedAt: null, updatedAt: new Date() })
      .where(
        scope.where(
          activities,
          eq(activities.id, input.id),
          isNull(activities.archivedAt),
          isNotNull(activities.publishedAt),
        ),
      )
      .returning({ id: activities.id });

    if (!row) {
      throw new DomainError("NOT_FOUND", NOT_FOUND_MESSAGE);
    }

    return row;
  },
});

const archiveActivityAction = secureAction({
  kind: "write",
  module: "kegiatan",
  action: "arsip",
  schema: archiveActivitySchema,
  mapError: mapDomainError,
  audit: {
    action: "kegiatan.arsip",
    entityType: "kegiatan",
    entityId: (row: ActivityIdRow) => row.id,
  },
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const now = new Date();
    const [row] = await db
      .update(activities)
      .set({
        archivedAt: now,
        archiveReason: input.reason,
        updatedAt: now,
      })
      .where(
        scope.where(
          activities,
          eq(activities.id, input.id),
          isNull(activities.archivedAt),
        ),
      )
      .returning({ id: activities.id });

    if (!row) {
      throw new DomainError("NOT_FOUND", NOT_FOUND_MESSAGE);
    }

    return row;
  },
});

export async function createActivity(input: unknown) {
  return revalidateAfterWrite(await createActivityAction(input));
}

export async function updateActivity(input: unknown) {
  return revalidateAfterWrite(await updateActivityAction(input));
}

export async function publishActivity(input: unknown) {
  return revalidateAfterWrite(await publishActivityAction(input));
}

export async function unpublishActivity(input: unknown) {
  return revalidateAfterWrite(await unpublishActivityAction(input));
}

export async function archiveActivity(input: unknown) {
  return revalidateAfterWrite(await archiveActivityAction(input));
}
