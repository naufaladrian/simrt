import { inflateRawSync } from "node:zlib";

export type XlsxCell = {
  value: string;
  kind: "text" | "number";
};

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, decimal: string) =>
      String.fromCodePoint(Number(decimal)),
    )
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");
}

export function parseCsv(input: string): string[][] {
  const text = input.startsWith("\uFEFF") ? input.slice(1) : input;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"' && field.length === 0) {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\r" || char === "\n") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

export function readZipEntries(buffer: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  let offset = 0;

  while (
    offset + 30 <= buffer.length &&
    buffer.readUInt32LE(offset) === 0x04034b50
  ) {
    const method = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const name = buffer
      .subarray(offset + 30, offset + 30 + nameLength)
      .toString("utf8");
    const dataStart = offset + 30 + nameLength + extraLength;
    const data = buffer.subarray(dataStart, dataStart + compressedSize);
    entries.set(name, method === 8 ? inflateRawSync(data) : Buffer.from(data));
    offset = dataStart + compressedSize;
  }

  return entries;
}

function columnIndex(letters: string): number {
  let value = 0;
  for (const char of letters) {
    value = value * 26 + (char.charCodeAt(0) - 64);
  }
  return value - 1;
}

export function readXlsx(
  buffer: Buffer,
  columnCount = 7,
): { sheetName: string; rows: XlsxCell[][] } {
  const entries = readZipEntries(buffer);
  const workbook = entries.get("xl/workbook.xml")?.toString("utf8") ?? "";
  const sheetName = /<sheet[^>]*name="([^"]+)"/.exec(workbook)?.[1] ?? "";
  const sheet =
    entries.get("xl/worksheets/sheet1.xml")?.toString("utf8") ?? "";
  const rows: XlsxCell[][] = [];

  for (const rowMatch of sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: XlsxCell[] = [];

    for (const cellMatch of rowMatch[1].matchAll(
      /<c r="([A-Z]+)\d+"([^>]*)>([\s\S]*?)<\/c>/g,
    )) {
      const [, letters, attrs, content] = cellMatch;
      const index = columnIndex(letters);

      if (content.includes("<is>")) {
        const text = /<t[^>]*>([\s\S]*?)<\/t>/.exec(content)?.[1] ?? "";
        cells[index] = { value: decodeXmlEntities(text), kind: "text" };
      } else {
        const raw = /<v>([\s\S]*?)<\/v>/.exec(content)?.[1] ?? "";
        cells[index] = {
          value: decodeXmlEntities(raw),
          kind: /\bt="/.test(attrs) ? "text" : "number",
        };
      }
    }

    rows.push(
      Array.from(
        { length: columnCount },
        (_, index) => cells[index] ?? { value: "", kind: "text" as const },
      ),
    );
  }

  return { sheetName, rows };
}
