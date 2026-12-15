import "server-only";

import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { scoped } from "@/lib/scope";
import type { Session } from "@/lib/session";
import { groups } from "./schema";

export async function getSessionGroupName(session: Session): Promise<string> {
  const { orgId, groupId } = session.user;
  const [group] = await getDb()
    .select({ name: groups.name })
    .from(groups)
    .where(scoped(orgId).where(groups, eq(groups.id, groupId)));

  return group.name;
}
