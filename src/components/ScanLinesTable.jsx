import { Plus, Trash2 } from "lucide-react";
import { DepartmentSelect } from "./lots.jsx";

let nextKey = 1;
export const newScanLine = (data = {}) => ({
  key: nextKey++,
  item_id: data.item_id ?? "",
  warehouse: data.warehouse ?? "",
  lot_no: data.lot_no ?? "",
  expiry_date: data.expiry_date ?? "",
  quantity: data.quantity == null ? "" : String(data.quantity),
  raw: data.raw ?? "",
});

// Editable lines read from a scanned document. errors: Map(lineIndex -> [messages]).
export default function ScanLinesTable({ lines, setLines, items, warehouses, errors = new Map(), showQuantityRequired = true }) {
  const update = (key, patch) => setLines((current) => current.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const remove = (key) => setLines((current) => current.filter((l) => l.key !== key));
  const unit = (id) => items.find((i) => i.id === Number(id))?.unit ?? "";

  return (
    <div className="scan-lines">
      {lines.length === 0 && <p className="muted small">No lines yet. Scan a document or add lines by hand.</p>}
      {lines.map((line, index) => {
        const lineErrors = errors.get(index);
        return (
          <div key={line.key} className={`scan-line ${lineErrors ? "has-error" : ""}`}>
            <span className="order-line-no">{index + 1}</span>
            <div className="scan-line-fields">
              <select
                aria-label={`Item for line ${index + 1}`}
                value={line.item_id}
                className={!line.item_id ? "needs-value" : ""}
                onChange={(e) => update(line.key, { item_id: e.target.value ? Number(e.target.value) : "" })}
              >
                <option value="">— Choose item —</option>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.item_code} — {item.item_name}
                  </option>
                ))}
              </select>
              <DepartmentSelect
                warehouses={[{ code: "", name: "— Department —" }, ...warehouses]}
                value={line.warehouse}
                onChange={(v) => update(line.key, { warehouse: v })}
              />
              <input
                aria-label={`Lot for line ${index + 1}`}
                placeholder="Lot no."
                value={line.lot_no}
                onChange={(e) => update(line.key, { lot_no: e.target.value })}
              />
              <input
                aria-label={`Expiry for line ${index + 1}`}
                type="date"
                value={line.expiry_date}
                onChange={(e) => update(line.key, { expiry_date: e.target.value })}
              />
              <div className="input-group plain scan-qty">
                <input
                  aria-label={`Quantity for line ${index + 1}`}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  placeholder={showQuantityRequired ? "Qty" : "Qty (optional)"}
                  value={line.quantity}
                  onChange={(e) => update(line.key, { quantity: e.target.value })}
                />
                {unit(line.item_id) && <span className="input-suffix">{unit(line.item_id)}</span>}
              </div>
              {line.raw && <span className="scan-raw" title="Text read from the image">“{line.raw}”</span>}
              {lineErrors && <span className="field-error">{lineErrors.join(" ")}</span>}
            </div>
            <button type="button" className="icon-btn" aria-label={`Remove line ${index + 1}`} onClick={() => remove(line.key)}>
              <Trash2 size={15} />
            </button>
          </div>
        );
      })}
      <button type="button" className="btn btn-secondary btn-sm add-line" onClick={() => setLines((c) => [...c, newScanLine()])}>
        <Plus size={14} /> Add line
      </button>
    </div>
  );
}

// Converts table lines to API rows (item_code based).
export function linesToRows(lines, items) {
  return lines.map((l) => ({
    item_code: items.find((i) => i.id === Number(l.item_id))?.item_code ?? "",
    warehouse: l.warehouse || null,
    lot_no: l.lot_no.trim(),
    expiry_date: l.expiry_date || null,
    quantity: l.quantity === "" ? null : Number(l.quantity),
  }));
}

export function errorsByLine(apiErrors = []) {
  const map = new Map();
  for (const e of apiErrors) map.set(e.row - 1, [...(map.get(e.row - 1) ?? []), e.error]);
  return map;
}
