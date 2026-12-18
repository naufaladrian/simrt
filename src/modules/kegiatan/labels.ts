export type GroupOriginType = "bapak" | "ibu";

export const groupOriginLabels: Record<GroupOriginType, string> = {
  bapak: "Bapak-bapak",
  ibu: "Ibu-ibu",
};

export const activityStatusLabels = {
  draft: "Draf",
  published: "Dipublikasikan",
  archived: "Diarsipkan",
} as const;

export type ActivityStatus = keyof typeof activityStatusLabels;

export const activityStatusFilterLabels = {
  all: "Semua",
  draft: "Draf",
  published: "Dipublikasikan",
  archived: "Diarsipkan",
} as const;

export function getActivityStatus(activity: {
  publishedAt: Date | null;
  archivedAt: Date | null;
}): ActivityStatus {
  if (activity.archivedAt) return "archived";
  if (activity.publishedAt) return "published";
  return "draft";
}
