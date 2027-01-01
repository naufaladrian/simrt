import "server-only";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "./errors";

export function revalidateAfterWrite<T>(
  result: ActionResult<T>,
  ...paths: string[]
): ActionResult<T> {
  if (result.ok) {
    for (const path of paths) revalidatePath(path);
  }
  return result;
}
