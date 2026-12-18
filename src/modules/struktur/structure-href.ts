export type StructureDialogMode =
  | "add-period"
  | "edit-period"
  | "add-position"
  | "edit-position"
  | "assign-holder"
  | "archive-position";

export function structureHref(
  periodId?: string | null,
  dialog?: { mode: StructureDialogMode; id?: string },
) {
  const query = new URLSearchParams();
  if (periodId) query.set("periode", periodId);
  if (dialog) query.set("aksi", dialog.mode);
  if (dialog?.id) query.set("id", dialog.id);
  return query.size > 0 ? `/struktur?${query}` : "/struktur";
}
