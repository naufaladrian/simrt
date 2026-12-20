import { deflateRawSync } from "node:zlib";

import { formatMonthYear } from "@/lib/format";
import { cashTypeLabels } from "./labels";
import type { CashTransactionType } from "./schema";

/** Satu transaksi aktif yang ikut diekspor, apa adanya dari database. */
export type CashExportTransaction = {
  transactionDate: string;
  type: CashTransactionType;
  categoryName: string;
  description: string;
  residentName: string | null;
  periodMonth: string | null;
  amount: number;
};

/** Satu baris rincian transaksi setelah dipetakan untuk CSV dan XLSX. */
export type CashExportRow = {
  transactionDate: string;
  typeLabel: string;
  categoryName: string;
  description: string;
  residentName: string;
  periodLabel: string;
  amount: number;
};

export type CashExportFile = {
  filename: string;
  mimeType: string;
  contentBase64: string;
};

export type CashExportFormat = "csv" | "xlsx";

export const cashExportHeaders = [
  "Tanggal Transaksi",
  "Jenis",
  "Kategori",
  "Deskripsi",
  "Warga",
  "Periode Iuran",
  "Nominal (Rp)",
] as const;

export function cashExportFilename(
  startDate: string,
  endDate: string,
  format: CashExportFormat,
): string {
  return `laporan-kas-${startDate}-${endDate}.${format}`;
}

/**
 * Pemetaan baris tunggal untuk kedua format. Warga dan periode iuran hanya
 * diisi untuk transaksi kas rutin; deskripsi memakai teks yang tersimpan.
 */
export function buildCashExportRows(
  transactions: CashExportTransaction[],
): CashExportRow[] {
  return transactions.map((transaction) => ({
    transactionDate: transaction.transactionDate,
    typeLabel: cashTypeLabels[transaction.type],
    categoryName: transaction.categoryName,
    description: transaction.description,
    residentName:
      transaction.type === "kas_rutin" ? (transaction.residentName ?? "") : "",
    periodLabel:
      transaction.type === "kas_rutin" && transaction.periodMonth
        ? formatMonthYear(transaction.periodMonth.slice(0, 7))
        : "",
    amount: transaction.amount,
  }));
}

function csvCell(value: string | number): string {
  if (typeof value === "number") return String(value);
  // Cegah formula injection saat dibuka di aplikasi spreadsheet.
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(guarded)) {
    return `"${guarded.replaceAll('"', '""')}"`;
  }
  return guarded;
}

export function buildCashReportCsv(rows: CashExportRow[]): string {
  const lines: Array<Array<string | number>> = [
    [...cashExportHeaders],
    ...rows.map((row) => [
      row.transactionDate,
      row.typeLabel,
      row.categoryName,
      row.description,
      row.residentName,
      row.periodLabel,
      row.amount,
    ]),
  ];

  return `\uFEFF${lines
    .map((line) => line.map((cell) => csvCell(cell)).join(","))
    .join("\r\n")}`;
}

// ---------------------------------------------------------------------------
// XLSX minimal (Office Open XML) tanpa dependency tambahan.
// Satu lembar "Transaksi", nominal sebagai sel angka, teks sebagai inlineStr.
// ---------------------------------------------------------------------------

const crcTable = (() => {
  const table = new Uint32Array(256);

  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }

  return table;
})();

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

type ZipEntry = { name: string; data: Buffer };

function createZip(entries: ZipEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  // Waktu tetap agar file deterministik. Format DOS: 1980-01-01 00:00.
  const dosTime = 0;
  const dosDate = 0x21;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const compressed = deflateRawSync(entry.data);
    const checksum = crc32(entry.data);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(name.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localParts.push(localHeader, name, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(entry.data.length, 24);
    centralHeader.writeUInt16LE(name.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centralParts.push(centralHeader, name);

    offset += localHeader.length + name.length + compressed.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const endOfCentralDirectory = Buffer.alloc(22);
  endOfCentralDirectory.writeUInt32LE(0x06054b50, 0);
  endOfCentralDirectory.writeUInt16LE(0, 4);
  endOfCentralDirectory.writeUInt16LE(0, 6);
  endOfCentralDirectory.writeUInt16LE(entries.length, 8);
  endOfCentralDirectory.writeUInt16LE(entries.length, 10);
  endOfCentralDirectory.writeUInt32LE(centralDirectory.length, 12);
  endOfCentralDirectory.writeUInt32LE(offset, 16);
  endOfCentralDirectory.writeUInt16LE(0, 20);

  return Buffer.concat([
    ...localParts,
    centralDirectory,
    endOfCentralDirectory,
  ]);
}

function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("\r", "&#13;")
    .replaceAll("\n", "&#10;");
}

function columnName(index: number): string {
  let result = "";
  let current = index + 1;

  while (current > 0) {
    const remainder = (current - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    current = Math.floor((current - 1) / 26);
  }

  return result;
}

function textCell(
  reference: string,
  value: string,
  style: number,
): string {
  return `<c r="${reference}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function numberCell(
  reference: string,
  value: number,
  style: number,
): string {
  return `<c r="${reference}" s="${style}"><v>${value}</v></c>`;
}

function buildSheetXml(rows: CashExportRow[]): string {
  const headerCells = cashExportHeaders
    .map((header, index) => textCell(`${columnName(index)}1`, header, 1))
    .join("");

  const dataRows = rows
    .map((row, rowIndex) => {
      const rowNumber = rowIndex + 2;
      const cells = [
        textCell(`A${rowNumber}`, row.transactionDate, 2),
        textCell(`B${rowNumber}`, row.typeLabel, 2),
        textCell(`C${rowNumber}`, row.categoryName, 2),
        textCell(`D${rowNumber}`, row.description, 2),
        textCell(`E${rowNumber}`, row.residentName, 2),
        textCell(`F${rowNumber}`, row.periodLabel, 2),
        numberCell(`G${rowNumber}`, row.amount, 3),
      ].join("");
      return `<row r="${rowNumber}">${cells}</row>`;
    })
    .join("");

  const lastRow = Math.max(rows.length + 1, 1);

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<dimension ref="A1:G${lastRow}"/>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols><col min="1" max="1" width="18" customWidth="1"/><col min="2" max="2" width="18" customWidth="1"/><col min="3" max="3" width="26" customWidth="1"/><col min="4" max="4" width="48" customWidth="1"/><col min="5" max="5" width="26" customWidth="1"/><col min="6" max="6" width="18" customWidth="1"/><col min="7" max="7" width="16" customWidth="1"/></cols>
<sheetData><row r="1">${headerCells}</row>${dataRows}</sheetData>
<autoFilter ref="A1:G${lastRow}"/>
</worksheet>`;
}

const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCF2E3"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Transaksi" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

const workbookRelationshipsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

const packageRelationshipsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;

const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;

const corePropertiesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:creator>SIMRT</dc:creator>
<cp:lastModifiedBy>SIMRT</cp:lastModifiedBy>
<dcterms:created xsi:type="dcterms:W3CDTF">2026-01-01T00:00:00Z</dcterms:created>
</cp:coreProperties>`;

const appPropertiesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
<Application>SIMRT</Application>
</Properties>`;

export function buildCashReportXlsx(rows: CashExportRow[]): Buffer {
  return createZip([
    { name: "[Content_Types].xml", data: Buffer.from(contentTypesXml, "utf8") },
    { name: "_rels/.rels", data: Buffer.from(packageRelationshipsXml, "utf8") },
    { name: "docProps/core.xml", data: Buffer.from(corePropertiesXml, "utf8") },
    { name: "docProps/app.xml", data: Buffer.from(appPropertiesXml, "utf8") },
    { name: "xl/workbook.xml", data: Buffer.from(workbookXml, "utf8") },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: Buffer.from(workbookRelationshipsXml, "utf8"),
    },
    { name: "xl/styles.xml", data: Buffer.from(stylesXml, "utf8") },
    {
      name: "xl/worksheets/sheet1.xml",
      data: Buffer.from(buildSheetXml(rows), "utf8"),
    },
  ]);
}
