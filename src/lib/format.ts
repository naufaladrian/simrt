export function formatRupiah(value: number): string {
  const rounded = Math.trunc(Number.isFinite(value) ? value : 0);
  const sign = rounded < 0 ? "-" : "";
  const digits = new Intl.NumberFormat("id-ID").format(Math.abs(rounded));
  return `${sign}Rp ${digits}`;
}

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

export function formatDateShort(dateValue: string | Date): string {
  const date = typeof dateValue === "string"
    ? new Date(
        dateValue.length === 10 ? `${dateValue}T00:00:00Z` : dateValue,
      )
    : dateValue;

  if (Number.isNaN(date.getTime())) {
    return typeof dateValue === "string" ? dateValue : "-";
  }

  const day = date.getUTCDate();
  const month = MONTHS_SHORT[date.getUTCMonth()];
  const year = date.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

const MONTHS_FULL = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

/** Memformat bulan `YYYY-MM` menjadi label Indonesia, mis. "Januari 2025". */
export function formatMonthYear(value: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value);
  if (!match) return value;
  return `${MONTHS_FULL[Number(match[2]) - 1]} ${match[1]}`;
}

export function formatDateTime(dateValue: string | Date): string {
  const date = typeof dateValue === "string" ? new Date(dateValue) : dateValue;

  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  const day = date.getDate();
  const month = MONTHS_SHORT[date.getMonth()];
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${day} ${month} ${year}, ${hours}.${minutes}`;
}
