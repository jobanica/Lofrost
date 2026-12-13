// CSV files for spreadsheets (Excel / Google Sheets). Pure, so it can be unit-tested.

export type CsvCell = string | number | null | undefined;

/** Centavos as a plain number a spreadsheet can add up: 123450 → "1234.50", -500 → "-5.00". */
export function csvMoney(centavos: number): string {
  if (!Number.isSafeInteger(centavos)) throw new RangeError("Centavos must be a safe integer");
  const abs = Math.abs(centavos);
  return `${centavos < 0 ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

function cell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  if (/^-?\d+(\.\d+)?$/.test(value)) return value; // a plain number, e.g. csvMoney(-500)
  // Text typed by people (store names, notes) must not run as a spreadsheet formula.
  let text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** Header + rows → CSV text with a BOM (so Excel reads ñ and ₱ correctly) and CRLF line ends. */
export function toCsv(header: string[], rows: CsvCell[][]): string {
  return "﻿" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
