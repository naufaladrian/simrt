import type { ActivityStatusFilter } from "../validators";

export type ActivityDialogMode =
  | "add"
  | "detail"
  | "edit"
  | "unpublish"
  | "archive"
  | "preview";

export function activityListHref(
  status: ActivityStatusFilter,
  search: string,
  dialog?: { mode: ActivityDialogMode; id?: string },
) {
  const query = new URLSearchParams();
  if (status !== "all") query.set("status", status);
  if (search) query.set("cari", search);
  if (dialog) query.set("aksi", dialog.mode);
  if (dialog?.id) query.set("id", dialog.id);
  return query.size ? `/kegiatan?${query}` : "/kegiatan";
}
