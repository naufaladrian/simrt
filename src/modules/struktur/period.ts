export const periodStatusLabels = {
  active: "Aktif",
  upcoming: "Akan datang",
  ended: "Berakhir",
} as const;

export type PeriodStatus = keyof typeof periodStatusLabels;

export function todayIsoDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(
    parts
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );

  return `${values.year}-${values.month}-${values.day}`;
}

export function getPeriodStatus(
  startDate: string,
  endDate: string,
  today: string = todayIsoDate(),
): PeriodStatus {
  if (endDate < today) return "ended";
  if (startDate > today) return "upcoming";
  return "active";
}
