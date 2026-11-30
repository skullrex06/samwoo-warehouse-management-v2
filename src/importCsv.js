// Client-side CSV parsing and normalisation for stock import.

export const IMPORT_FIELDS = [
  { key: "item_code", label: "Item Code", aliases: ["item code", "code", "item", "kod item", "item no", "part no"] },
  { key: "item_name", label: "Item Name", aliases: ["item name", "name", "nama item", "item description"] },
  { key: "unit", label: "Unit", aliases: ["unit", "uom", "unit of measure"] },
  { key: "description", label: "Description", aliases: ["description", "desc", "remarks item"] },
  { key: "min_stock", label: "Min Stock", aliases: ["min stock", "minimum stock", "min", "reorder level"] },
  { key: "warehouse", label: "Department", aliases: ["department", "dept", "warehouse", "wh"] },
  { key: "lot_no", label: "Lot No", aliases: ["lot no", "lot", "lot number", "batch", "batch no", "batch number"] },
  { key: "expiry_date", label: "Expiry Date", aliases: ["expiry date", "expiry", "exp date", "exp", "expire date", "expired date"] },
  { key: "location", label: "Location", aliases: ["location", "loc", "bin", "rack"] },
  { key: "quantity", label: "Quantity", aliases: ["quantity", "qty"] },
];

export const TEMPLATE_ROWS = [
  ["P-100", "Pigment Red 57", "kg", "Powder, 25kg bag", "50", "PIG WH", "PR-2410", "31/03/2027", "P-1-1", "125"],
  ["P-100", "", "", "", "", "QC WIP WH", "PR-2411", "30/06/2027", "QC-1", "25"],
  ["A-100", "Steel Bolt M8", "pcs", "", "200", "Main WH", "", "", "A-1-1", "1000"],
];

// RFC 4180-style parser. Detects comma, semicolon or tab delimiters.
export function parseCsv(text) {
  const source = text.replace(/^﻿/, "");
  const firstLine = source.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = [",", ";", "\t"].reduce((best, d) =>
    firstLine.split(d).length > firstLine.split(best).length ? d : best
  , ",");

  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

const normalizeHeader = (h) => h.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Converts common spreadsheet date formats to YYYY-MM-DD. Returns the input
// unchanged when it can't be understood (the server then reports it).
export function normalizeDate(value) {
  const v = String(value ?? "").trim();
  if (!v) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  let m = v.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) {
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  if (/^\d{5}$/.test(v)) {
    // Excel serial date (days since 1899-12-30).
    const date = new Date(Date.UTC(1899, 11, 30) + Number(v) * 86400000);
    return date.toISOString().slice(0, 10);
  }
  const months = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  m = v.match(/^(\d{1,2})[\s-]([a-z]{3})[a-z]*[\s-](\d{2}|\d{4})$/i);
  if (m && months[m[2].toLowerCase()]) {
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${year}-${String(months[m[2].toLowerCase()]).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return v;
}

const normalizeNumber = (value) => String(value ?? "").trim().replace(/,(?=\d{3}(\D|$))/g, "");

// Maps parsed CSV rows to import objects. Returns { rows, mapped, unknown, missing }.
export function mapRows(table) {
  if (table.length < 2) return { rows: [], mapped: [], unknown: [], missing: ["item_code"] };
  const [header, ...body] = table;
  const columns = header.map((h) => {
    const n = normalizeHeader(h);
    return IMPORT_FIELDS.find((f) => normalizeHeader(f.key) === n || f.aliases.includes(n))?.key ?? null;
  });
  const mapped = IMPORT_FIELDS.filter((f) => columns.includes(f.key)).map((f) => f.label);
  const unknown = header.filter((h, i) => !columns[i] && h.trim());
  const missing = columns.includes("item_code") ? [] : ["Item Code"];

  const rows = body.map((cells) => {
    const row = {};
    columns.forEach((key, i) => {
      if (!key) return;
      const value = (cells[i] ?? "").trim();
      if (key === "expiry_date") row[key] = normalizeDate(value);
      else if (key === "quantity" || key === "min_stock") row[key] = normalizeNumber(value);
      else row[key] = value;
    });
    return row;
  });
  return { rows, mapped, unknown, missing };
}

export function templateCsv() {
  const escape = (v) => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
  return [IMPORT_FIELDS.map((f) => f.label), ...TEMPLATE_ROWS].map((r) => r.map(escape).join(",")).join("\n");
}
