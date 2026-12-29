export type ResidentStatus = "active" | "archived";

export function residentListHref(
  status: ResidentStatus,
  search: string,
  dialog?: { mode: "add" | "detail" | "edit" | "restore"; id?: string },
  page = 1,
) {
  const query = new URLSearchParams();
  if (status === "archived") query.set("status", "arsip");
  if (search) query.set("cari", search);
  if (page > 1) query.set("halaman", String(page));
  if (dialog) query.set("aksi", dialog.mode);
  if (dialog?.id) query.set("id", dialog.id);
  return query.size ? `/warga?${query}` : "/warga";
}
