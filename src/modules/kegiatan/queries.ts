import "server-only";

import {
  asc,
  desc,
  eq,
  gte,
  ilike,
  isNotNull,
  isNull,
  sql,
  type SQL,
} from "drizzle-orm";
import { getDb } from "@/db";
import { activities, groups, organizations } from "@/db/schema";
import { secureAction } from "@/lib/action";
import { groupScoped, scoped } from "@/lib/scope";
import { groupOriginLabels, type GroupOriginType } from "./labels";
import {
  activityIdSchema,
  activityListSchema,
  upcomingActivitiesSchema,
} from "./validators";

const activityFields = {
  id: activities.id,
  title: activities.title,
  description: activities.description,
  location: activities.location,
  startsAt: activities.startsAt,
  endsAt: activities.endsAt,
  publishedAt: activities.publishedAt,
  createdBy: activities.createdBy,
  createdAt: activities.createdAt,
  updatedAt: activities.updatedAt,
  archivedAt: activities.archivedAt,
  archiveReason: activities.archiveReason,
};

export type Activity = {
  id: string;
  title: string;
  description: string;
  location: string;
  startsAt: Date;
  endsAt: Date;
  publishedAt: Date | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
  archiveReason: string | null;
};

export type ActivityCounts = {
  all: number;
  draft: number;
  published: number;
  archived: number;
};

export type PublicAnnouncement = {
  id: string;
  title: string;
  description: string;
  location: string;
  startsAt: Date;
  endsAt: Date;
  groupLabel: string;
};

export type PublicAnnouncementsState =
  | { status: "empty" }
  | { status: "ambiguous" }
  | { status: "ready"; announcements: PublicAnnouncement[] };

const list = secureAction({
  kind: "read",
  module: "kegiatan",
  action: "lihat",
  schema: activityListSchema,
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const conditions: SQL[] = [];

    if (input.status === "draft") {
      conditions.push(isNull(activities.archivedAt), isNull(activities.publishedAt));
    } else if (input.status === "published") {
      conditions.push(
        isNull(activities.archivedAt),
        isNotNull(activities.publishedAt),
      );
    } else if (input.status === "archived") {
      conditions.push(isNotNull(activities.archivedAt));
    }

    if (input.search) {
      const pattern = `%${input.search.replace(/[\\%_]/g, "\\$&")}%`;
      conditions.push(ilike(activities.title, pattern));
    }

    const [rows, [counts]] = await Promise.all([
      db
        .select(activityFields)
        .from(activities)
        .where(scope.where(activities, ...conditions))
        .orderBy(
          sql`${activities.archivedAt} is not null`,
          desc(activities.startsAt),
          desc(activities.id),
        ),
      db
        .select({
          all: sql<number>`count(*)`.mapWith(Number),
          draft:
            sql<number>`count(*) filter (where ${activities.archivedAt} is null and ${activities.publishedAt} is null)`.mapWith(
              Number,
            ),
          published:
            sql<number>`count(*) filter (where ${activities.archivedAt} is null and ${activities.publishedAt} is not null)`.mapWith(
              Number,
            ),
          archived:
            sql<number>`count(*) filter (where ${activities.archivedAt} is not null)`.mapWith(
              Number,
            ),
        })
        .from(activities)
        .where(scope.where(activities)),
    ]);

    return {
      rows,
      counts: counts ?? { all: 0, draft: 0, published: 0, archived: 0 },
    };
  },
});

const get = secureAction({
  kind: "read",
  module: "kegiatan",
  action: "lihat",
  schema: activityIdSchema,
  async handler({ db, orgId, groupId, input }) {
    const scope = groupScoped(orgId, groupId);
    const [activity] = await db
      .select(activityFields)
      .from(activities)
      .where(scope.where(activities, eq(activities.id, input.id)));
    return activity ?? null;
  },
});

export type UpcomingActivity = {
  id: string;
  title: string;
  location: string;
  startsAt: Date;
  endsAt: Date;
};

const listUpcomingAction = secureAction({
  kind: "read",
  module: "kegiatan",
  action: "lihat",
  schema: upcomingActivitiesSchema,
  async handler({ db, orgId, groupId }) {
    const scope = groupScoped(orgId, groupId);
    return db
      .select({
        id: activities.id,
        title: activities.title,
        location: activities.location,
        startsAt: activities.startsAt,
        endsAt: activities.endsAt,
      })
      .from(activities)
      .where(
        scope.where(
          activities,
          isNull(activities.archivedAt),
          gte(activities.startsAt, new Date()),
        ),
      )
      .orderBy(asc(activities.startsAt), asc(activities.id))
      .limit(3);
  },
});

export async function listUpcomingActivities(input: unknown) {
  "use server";
  return listUpcomingAction(input);
}

export async function listActivities(input: unknown) {
  "use server";
  return list(input);
}

export async function getActivity(input: unknown) {
  "use server";
  return get(input);
}

/**
 * Pengumuman publik hanya berasal dari satu organisasi dan hanya memuat
 * kegiatan terbit yang belum diarsipkan. Data pembuat dan alasan arsip tidak
 * pernah dipilih di sini.
 */
export async function getPublicAnnouncements(): Promise<PublicAnnouncementsState> {
  const db = getDb();

  return db.transaction(
    async (tx) => {
      const orgRows = await tx
        .select({ id: organizations.id })
        .from(organizations)
        .limit(2);

      if (orgRows.length === 0) {
        return { status: "empty" as const };
      }

      if (orgRows.length > 1) {
        return { status: "ambiguous" as const };
      }

      const orgId = orgRows[0].id;
      const rows = await tx
        .select({
          id: activities.id,
          title: activities.title,
          description: activities.description,
          location: activities.location,
          startsAt: activities.startsAt,
          endsAt: activities.endsAt,
          groupType: groups.type,
        })
        .from(activities)
        .innerJoin(groups, eq(groups.id, activities.groupId))
        .where(
          scoped(orgId).where(
            activities,
            isNotNull(activities.publishedAt),
            isNull(activities.archivedAt),
          ),
        )
        .orderBy(asc(activities.startsAt), asc(activities.id));

      return {
        status: "ready" as const,
        announcements: rows.map((row) => ({
          id: row.id,
          title: row.title,
          description: row.description,
          location: row.location,
          startsAt: row.startsAt,
          endsAt: row.endsAt,
          groupLabel: groupOriginLabels[row.groupType as GroupOriginType],
        })),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
