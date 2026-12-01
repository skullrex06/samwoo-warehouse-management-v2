import { useMemo, useState } from "react";
import { FileText, ScanLine } from "lucide-react";
import { apiRequest } from "../api.js";
import { buildItems } from "../format.js";
import { parseDocument } from "../ocrParse.js";
import Drawer from "./Drawer.jsx";
import ScanButton from "./ScanButton.jsx";
import ScanLinesTable, { errorsByLine, linesToRows, newScanLine } from "./ScanLinesTable.jsx";
import { DepartmentSelect } from "./lots.jsx";
import { Spinner } from "./ui.jsx";
import { useFeedback } from "./Feedback.jsx";

// Receive goods from a photo of the supplier's delivery order / invoice.
export default function ScanReceiveDrawer({ stock, warehouses, onClose, onSaved }) {
  const { notify } = useFeedback();
  const items = useMemo(() => buildItems(stock), [stock]);
  const [party, setParty] = useState("");
  const [reference, setReference] = useState("");
  const [department, setDepartment] = useState(warehouses[0]?.code ?? "MAIN");
  const [lines, setLines] = useState([]);
  const [rawText, setRawText] = useState("");
  const [preview, setPreview] = useState(null);
  const [errors, setErrors] = useState(new Map());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function applyScan(text, file) {
    const result = parseDocument(text, items);
    setRawText(text);
    setPreview(URL.createObjectURL(file));
    if (result.supplier && !party) setParty(result.supplier);
    if (result.reference && !reference) setReference(result.reference);
    setLines(result.lines.map((l) => newScanLine({ ...l, warehouse: department })));
    setErrors(new Map());
    notify(
      result.lines.length
        ? `Found ${result.lines.length} line${result.lines.length === 1 ? "" : "s"}. Please check them before receiving.`
        : "No known items found in the scan. Add the lines by hand, or check the item codes.",
      result.lines.length ? "success" : "error"
    );
  }

  async function submit() {
    setError("");
    const rows = linesToRows(lines, items).map((r) => ({ ...r, warehouse: r.warehouse || department }));
    if (!rows.length) return setError("Add at least one line.");
    setSaving(true);
    try {
      const result = await apiRequest("/api/movements/incoming-batch", {
        method: "POST",
        body: { party: party.trim() || null, reference: reference.trim() || null, notes: "Scanned delivery order", rows },
      });
      if (!result.imported) {
        setErrors(errorsByLine(result.errors));
        setError("Some lines need fixing (marked in red). Nothing has been received yet.");
        setSaving(false);
        return;
      }
      notify(`Received ${rows.length} line${rows.length === 1 ? "" : "s"}${reference.trim() ? ` from ${reference.trim()}` : ""}.`);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Drawer
      title="Scan supplier DO"
      subtitle="Photograph the supplier's delivery order or invoice. Check the lines, then receive them all."
      onClose={onClose}
      width={860}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={saving || !lines.length}>
            {saving && <Spinner />}
            Receive {lines.length || ""} line{lines.length === 1 ? "" : "s"}
          </button>
        </>
      }
    >
      <div className="form">
        <div className="scan-top">
          <div className={`scan-preview ${preview ? "" : "empty"}`}>
            {preview ? <img src={preview} alt="Scanned document" /> : <FileText size={28} />}
          </div>
          <div className="scan-top-body">
            <ScanButton label={preview ? "Scan again" : "Take / choose photo"} onText={applyScan} className="btn btn-primary" />
            <p className="muted small">
              Tips: lay the page flat, fill the frame, avoid shadows and glare. Reading takes a few seconds; the first scan also
              downloads the OCR engine.
            </p>
          </div>
        </div>

        <div className="form-row">
          <label className="field">
            <span className="field-label">Supplier</span>
            <input value={party} onChange={(e) => setParty(e.target.value)} placeholder="Read from the document" />
          </label>
          <label className="field">
            <span className="field-label">Supplier DO / invoice no.</span>
            <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Read from the document" />
          </label>
        </div>
        <label className="field">
          <span className="field-label">Receive into department</span>
          <DepartmentSelect
            warehouses={warehouses}
            value={department}
            onChange={(v) => {
              setDepartment(v);
              setLines((current) => current.map((l) => ({ ...l, warehouse: v })));
            }}
          />
          <span className="field-hint">Applies to all lines; you can still change a single line below.</span>
        </label>

        <h4 className="form-section">
          <ScanLine size={13} /> Lines
        </h4>
        <ScanLinesTable lines={lines} setLines={setLines} items={items} warehouses={warehouses} errors={errors} />

        {rawText && (
          <details className="field-help">
            <summary>Text read from the photo</summary>
            <pre className="ocr-text">{rawText}</pre>
          </details>
        )}
        {error && <div className="alert alert-error">{error}</div>}
      </div>
    </Drawer>
  );
}
