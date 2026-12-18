const JAKARTA_TIME_ZONE = "Asia/Jakarta";

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

type JakartaParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

function getJakartaParts(value: Date | string): JakartaParts | null {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return null;

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: JAKARTA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const values: Partial<Record<Intl.DateTimeFormatPartTypes, number>> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      values[part.type] = Number(part.value);
    }
  }

  if (
    values.year === undefined ||
    values.month === undefined ||
    values.day === undefined ||
    values.hour === undefined ||
    values.minute === undefined
  ) {
    return null;
  }

  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
  };
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function dateKey(parts: JakartaParts): string {
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

function formatDateParts(parts: JakartaParts): string {
  return `${parts.day} ${MONTHS_SHORT[parts.month - 1]} ${parts.year}`;
}

function formatTimeParts(parts: JakartaParts): string {
  return `${pad(parts.hour)}.${pad(parts.minute)}`;
}

/** Nilai input `datetime-local` dalam zona waktu lokal Jakarta (WIB). */
export function toJakartaDateTimeInput(value: Date | string): string {
  const parts = getJakartaParts(value);
  if (!parts) return "";
  return `${dateKey(parts)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

/**
 * Mengubah nilai input `datetime-local` yang dibaca sebagai waktu Jakarta (WIB)
 * menjadi ISO UTC yang menyimpan zona waktu secara eksplisit.
 */
export function fromJakartaDateTimeInput(value: string): string {
  const trimmed = value.trim();
  const match =
    /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);

  if (!match) return trimmed;

  const date = new Date(
    `${match[1]}T${match[2]}:${match[3]}:${match[4] ?? "00"}+07:00`,
  );
  return Number.isNaN(date.getTime()) ? trimmed : date.toISOString();
}

export function formatActivityDate(value: Date | string): string {
  const parts = getJakartaParts(value);
  return parts ? formatDateParts(parts) : "-";
}

export function formatActivityTime(value: Date | string): string {
  const parts = getJakartaParts(value);
  return parts ? formatTimeParts(parts) : "-";
}

export function formatActivityDateTime(value: Date | string): string {
  const parts = getJakartaParts(value);
  if (!parts) return "-";
  return `${formatDateParts(parts)}, ${formatTimeParts(parts)} WIB`;
}

export function formatActivitySchedule(
  startsAt: Date | string,
  endsAt: Date | string,
): string {
  const start = getJakartaParts(startsAt);
  const end = getJakartaParts(endsAt);
  if (!start || !end) return "-";

  if (dateKey(start) === dateKey(end)) {
    return `${formatDateParts(start)} · ${formatTimeParts(start)}–${formatTimeParts(end)} WIB`;
  }

  return `${formatDateParts(start)} ${formatTimeParts(start)} – ${formatDateParts(end)} ${formatTimeParts(end)} WIB`;
}
