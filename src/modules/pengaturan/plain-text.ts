/**
 * Memecah teks biasa menjadi paragraf aman. Setiap baris non-kosong menjadi
 * satu paragraf dan selalu dirender sebagai teks React, bukan HTML.
 */
export function splitPlainTextParagraphs(
  value: string | null | undefined,
): string[] {
  if (!value) {
    return [];
  }

  return value
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}
