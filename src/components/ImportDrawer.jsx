import { useMemo, useRef, useState } from "react";
import { CheckCircle2, Download, FileUp, Upload } from "lucide-react";
import { apiRequest } from "../api.js";
import { buildItems, daysUntil, formatNumber, warehouseName } from "../format.js";
import { parseStockList } from "../ocrParse.js";
import ScanButton from "./ScanButton.jsx";
import ScanLinesTable, { linesToRows, newScanLine } from "./ScanLinesTable.jsx";
import { IMPORT_FIELDS, mapRows, parseCsv, templateCsv } from "../importCsv.js";
import Drawer from "./Drawer.jsx";
import { Spinner } from "./ui.jsx";
import { useFeedback } from "./Feedback.jsx";

function downloadTemplate() {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([`﻿${templateCsv()}`], { type: "text/csv;charset=utf-8" }));
  link.download = "stock-import-template.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const statusText = {
  new: "New",
  "new (repeat)": "New",
  existing: "Existing",
  none: "—",
};

export default function ImportDrawer({ warehouses, stock = [], onClose, onImported }) {
  const items = useMemo(() => buildItems(stock), [stock]);
  const [scanLines, setScanLines] = useState(null);
  const [scanText, setScanText] = useState("");
  const [replace, setReplace] = useState(false);
  const { notify, confirm } = useFeedback();
  const fileRef = useRef(null);
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState(null); // { rows, mapped, unknown, missing }
  const [preview, setPreview] = useState(null); // API dry-run result
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  async function loadFile(file) {
    if (!file) return;
    setError("");
    setPreview(null);
    setScanLines(null);
    setFileName(file.name);
    if (!/\.(csv|txt)$/i.test(file.name)) {
      setParsed(null);
      setError("Please upload a .csv file. In Excel: File → Save As → CSV UTF-8.");
      return;
    }
    await checkRows(mapRows(parseCsv(await file.text())));
  }

  function applyScan(text) {
    const { rows } = parseStockList(text, items, warehouses);
    setScanText(text);
    setScanLines(rows.map((r) => newScanLine(r)));
    setPreview(null);
    setParsed(null);
    setFileName("");
    setError(rows.length ? "" : "No known items found in the photo. Add rows by hand or check the item codes.");
  }

  async function checkScanLines() {
    const rows = linesToRows(scanLines, items).map((r) => ({ ...r, quantity: r.quantity ?? "" }));
    await checkRows({ rows, mapped: [], unknown: [], missing: [] });
  }

  async function checkRows(result, replaceAll = replace) {
    setError("");
    setPreview(null);
    setParsed(result);
    if (result.missing.length) {
      setError(`Missing required column: ${result.missing.join(", ")}. Use the template headers.`);
      return;
    }
    if (!result.rows.length) {
      setError("The file has no data rows.");
      return;
    }
    if (result.rows.length > 1000) {
      setError(`The file has ${result.rows.length} rows. Split it into files of 1,000 rows or fewer.`);
      return;
    }
    setBusy(true);
    try {
      setPreview(
        await apiRequest("/api/import/preview", { method: "POST", body: { rows: result.rows, replace: replaceAll } })
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function toggleReplace(next) {
    setReplace(next);
    if (parsed?.rows?.length) checkRows(parsed, next);
  }

  async function runImport() {
    if (replace) {
      const wipe = preview.summary.replace ?? {};
      const ok = await confirm({
        title: "Delete all stock data and replace it?",
        message:
          `This permanently deletes ${formatNumber(wipe.items ?? 0)} items, ${formatNumber(wipe.lots ?? 0)} stock lines, ` +
          `${formatNumber(wipe.movements ?? 0)} movement history records, ${formatNumber(wipe.counts ?? 0)} stock counts` +
          `${wipe.pending ? ` and ${formatNumber(wipe.pending)} pending outgoing orders` : ""}, ` +
          `then imports ${formatNumber(preview.summary.rows)} rows from this file. User accounts are kept. This can't be undone.`,
        confirmLabel: "Delete & import",
        tone: "danger",
        requireText: "REPLACE",
      });
      if (!ok) return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest("/api/import", { method: "POST", body: { rows: parsed.rows, replace } });
      if (!result.imported) {
        setPreview(result);
        setBusy(false);
        return;
      }
      notify(
        replace
          ? `Old stock data deleted. Imported ${result.summary.rows} rows (${result.reference}).`
          : `Imported ${result.summary.rows} rows (${result.reference}).`
      );
      onImported();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const errorsByRow = new Map();
  for (const e of preview?.errors ?? []) {
    errorsByRow.set(e.row, [...(errorsByRow.get(e.row) ?? []), e.error]);
  }
  const canImport = preview && preview.ok && !busy;

  return (
    <Drawer
      title="Import stock"
      subtitle="Add items and lots from a spreadsheet. Nothing is saved until you confirm."
      onClose={onClose}
      width={820}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${replace ? "btn-danger" : "btn-primary"}`}
            disabled={!canImport}
            onClick={runImport}
          >
            {busy && preview ? <Spinner /> : <Upload size={15} />}
            {preview?.ok ? `${replace ? "Replace & import" : "Import"} ${preview.summary.rows} rows` : replace ? "Replace & import" : "Import"}
          </button>
        </>
      }
    >
      <div className="form">
        <ol className="steps">
          <li>
            <strong>Download the template</strong> and fill one row per item × department × lot.
            <button type="button" className="btn btn-sm btn-secondary" onClick={downloadTemplate}>
              <Download size={14} /> Template (.csv)
            </button>
          </li>
          <li>
            <strong>Save as CSV</strong> from Excel (File → Save As → CSV UTF-8) and upload it below.
          </li>
          <li>
            <strong>Check the preview</strong>, then import. Quantities are <em>added</em> to stock and logged in Movement
            History.
          </li>
        </ol>

        <label
          className={`dropzone ${dragging ? "dragging" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            loadFile(e.dataTransfer.files?.[0]);
          }}
        >
          <FileUp size={22} />
          <span>
            <strong>{fileName || "Choose a CSV file"}</strong>
            <small>{fileName ? "Click to choose a different file" : "or drag and drop it here"}</small>
          </span>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              loadFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>

        <div className="scan-hint">
          <ScanButton label="Scan paper list" className="btn btn-sm btn-secondary" size={14} onText={applyScan} />
          <span className="muted small">
            No spreadsheet? Photograph a printed or handwritten stock list; it becomes rows you can check and correct.
          </span>
        </div>

        {scanLines && (
          <div className="scan-block">
            <h4 className="form-section">Rows from photo</h4>
            <ScanLinesTable
              lines={scanLines}
              setLines={setScanLines}
              items={items}
              warehouses={warehouses}
              showQuantityRequired={false}
            />
            <button type="button" className="btn btn-primary btn-sm" onClick={checkScanLines} disabled={!scanLines.length || busy}>
              Check rows
            </button>
            {scanText && (
              <details className="field-help">
                <summary>Text read from the photo</summary>
                <pre className="ocr-text">{scanText}</pre>
              </details>
            )}
          </div>
        )}

        <details className="field-help">
          <summary>Column guide</summary>
          <ul>
            <li><strong>Item Code</strong> (required). New items also need <strong>Item Name</strong> and <strong>Unit</strong>; existing items' details are not changed.</li>
            <li><strong>Department</strong>: {warehouses.map((w) => w.name).join(", ")} (or codes {warehouses.map((w) => w.code).join(", ")}). Required when a row has stock.</li>
            <li><strong>Lot No</strong> and <strong>Expiry Date</strong> (dd/mm/yyyy or yyyy-mm-dd) are optional. Leave Quantity empty to create the item only.</li>
            <li>Recognised headers: {IMPORT_FIELDS.map((f) => f.label).join(", ")}.</li>
          </ul>
        </details>

        {parsed?.unknown?.length > 0 && (
          <div className="alert alert-info">Ignored columns: {parsed.unknown.join(", ")}</div>
        )}
        {error && <div className="alert alert-error">{error}</div>}
        {busy && !preview && <p className="muted small"><Spinner /> Checking file…</p>}

        <label className={`switch-row replace-row ${replace ? "active" : ""}`}>
          <input type="checkbox" checked={replace} onChange={(e) => toggleReplace(e.target.checked)} />
          <span>
            <strong>Replace all existing stock</strong>
            <small>
              Delete every item, stock line, movement record, stock count and pending order first, so this file becomes the
              whole inventory. User accounts and departments are kept. Use this for a fresh start.
            </small>
          </span>
        </label>

        {preview && (
          <>
            {replace && preview.summary.replace && (
              <div className="alert alert-error">
                <strong>Will be deleted first:</strong> {formatNumber(preview.summary.replace.items)} items,{" "}
                {formatNumber(preview.summary.replace.lots)} stock lines, {formatNumber(preview.summary.replace.movements)} movement
                records, {formatNumber(preview.summary.replace.counts)} stock counts
                {preview.summary.replace.pending ? `, ${formatNumber(preview.summary.replace.pending)} pending orders` : ""}.
              </div>
            )}
            <div className="import-summary">
              <div><span>Rows</span><strong>{formatNumber(preview.summary.rows)}</strong></div>
              <div><span>New items</span><strong>{formatNumber(preview.summary.new_items)}</strong></div>
              <div><span>New lots</span><strong>{formatNumber(preview.summary.new_lots)}</strong></div>
              <div>
                <span>Problems</span>
                <strong className={preview.errors.length ? "text-danger" : "text-success"}>
                  {preview.errors.length ? formatNumber(preview.errors.length) : <CheckCircle2 size={18} />}
                </strong>
              </div>
            </div>
            {preview.errors.length > 0 && (
              <div className="alert alert-error">
                Fix the rows marked below in your spreadsheet and upload it again. Nothing has been imported.
              </div>
            )}
            <div className="table-wrap import-table">
              <table className="table table-responsive">
                <thead>
                  <tr>
                    <th>Row</th>
                    <th>Item</th>
                    <th>Department</th>
                    <th>Lot</th>
                    <th>Expiry</th>
                    <th className="num">Qty</th>
                    <th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {[...preview.preview.map((row, i) => [row, i])]
                    .sort(([a], [b]) => Number(errorsByRow.has(b.row)) - Number(errorsByRow.has(a.row)))
                    .map(([row, i]) => {
                    const rowErrors = errorsByRow.get(row.row);
                    const source = parsed.rows[i] ?? {};
                    return (
                      <tr key={row.row} className={rowErrors ? "row-error" : ""}>
                        <td data-label="Row" className="muted">{row.row + 1}</td>
                        <td data-label="Item">
                          <div className="cell-item">
                            <strong>{row.item_code || "—"}</strong>
                            <span>{statusText[row.item_status] ?? ""} item</span>
                          </div>
                        </td>
                        <td data-label="Department">{row.warehouse ? warehouseName(row.warehouse, warehouses) : <span className="muted">—</span>}</td>
                        <td data-label="Lot">
                          {row.warehouse ? (
                            <div className="cell-item">
                              <strong>{row.lot_no || "No lot"}</strong>
                              <span>{statusText[row.lot_status]} lot</span>
                            </div>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td data-label="Expiry">{source.expiry_date || <span className="muted">—</span>}</td>
                        <td data-label="Qty" className="num">{row.quantity ? `+${formatNumber(row.quantity)}` : <span className="muted">—</span>}</td>
                        <td data-label="Result" className="wrap">
                          {rowErrors ? (
                            <span className="text-danger">{rowErrors.join(" ")}</span>
                          ) : source.expiry_date && daysUntil(source.expiry_date) < 0 ? (
                            <span className="text-warning">OK · already expired</span>
                          ) : (
                            <span className="text-success">OK</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="muted small">Row numbers match your spreadsheet (row 1 is the header).</p>
          </>
        )}
      </div>
    </Drawer>
  );
}
