// Builds a CSV (Excel-friendly, UTF-8 BOM) from rows and triggers a download.
// columns: [[header, row => value], ...]
export function downloadCsv(name, columns, rows) {
  const escape = (value) => {
    const text = value == null ? "" : String(value);
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const csv = [
    columns.map(([label]) => escape(label)).join(","),
    ...rows.map((row) => columns.map(([, get]) => escape(get(row))).join(",")),
  ].join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
  link.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
