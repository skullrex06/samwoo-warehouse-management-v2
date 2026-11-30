import { useMemo, useState } from "react";
import { AlertTriangle, Plus, Trash2 } from "lucide-react";
import { apiRequest } from "../api.js";
import { availableQuantity, expiryStatus, formatDate, formatNumber, realLots, warehouseName } from "../format.js";
import Drawer from "./Drawer.jsx";
import ItemPicker from "./ItemPicker.jsx";
import { lotOptions } from "./lots.jsx";
import { Spinner } from "./ui.jsx";
import { useFeedback } from "./Feedback.jsx";

let nextKey = 1;
const newLine = (stockId = null) => ({ key: nextKey++, stockId, quantity: "" });

// New outgoing order (delivery order) with one or more lines.
export default function OutgoingDrawer({ stock, warehouses, initial = {}, onClose, onSaved, onPrint }) {
  const { notify } = useFeedback();
  const lots = useMemo(() => realLots(stock), [stock]);
  const options = useMemo(() => lotOptions(stock, warehouses, { requireAvailable: true }), [stock, warehouses]);

  const [lines, setLines] = useState([newLine(initial.stockId ?? null)]);
  const [party, setParty] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const updateLine = (key, patch) => setLines((current) => current.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const removeLine = (key) => setLines((current) => (current.length > 1 ? current.filter((l) => l.key !== key) : current));

  // Total requested per lot across lines, to check against availability.
  const requested = new Map();
  for (const line of lines) {
    const q = Number(line.quantity);
    if (line.stockId && q > 0) requested.set(line.stockId, (requested.get(line.stockId) ?? 0) + q);
  }

  const checked = lines.map((line) => {
    const lot = lots.find((l) => l.id === line.stockId) ?? null;
    const q = Number(line.quantity);
    const qtyValid = line.quantity !== "" && q > 0;
    const available = lot ? availableQuantity(lot) : 0;
    const over = lot && qtyValid && (requested.get(lot.id) ?? 0) > available;
    return { ...line, lot, qtyValid, available, over };
  });
  const partyMissing = !party.trim();
  const hasProblem = partyMissing || checked.some((l) => !l.lot || !l.qtyValid || l.over);

  async function submit(event) {
    event.preventDefault();
    setSubmitted(true);
    setError("");
    if (hasProblem) return;
    setSaving(true);
    try {
      const result = await apiRequest("/api/movements/outgoing", {
        method: "POST",
        body: {
          party: party.trim(),
          reference: reference.trim() || null,
          notes: notes.trim() || null,
          lines: checked.map((l) => ({ stock_id: l.lot.id, quantity: Number(l.quantity) })),
        },
      });
      notify(`Order ${result.reference} created: ${result.lines.length} line${result.lines.length === 1 ? "" : "s"} reserved.`);
      onSaved();
      onClose();
      onPrint?.(result.reference);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Drawer
      title="New outgoing order"
      subtitle="Each line is reserved now and deducted when the order is dispatched."
      onClose={onClose}
      width={640}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="outgoing-form" className="btn btn-primary" disabled={saving}>
            {saving && <Spinner />}
            Create & reserve
          </button>
        </>
      }
    >
      <form id="outgoing-form" className="form" onSubmit={submit} noValidate>
        <div className="form-row">
          <label className="field">
            <span className="field-label">Customer / destination *</span>
            <input
              className={submitted && partyMissing ? "invalid" : ""}
              value={party}
              onChange={(e) => setParty(e.target.value)}
              placeholder="e.g. Kilang Perak Sdn Bhd"
              data-autofocus
            />
            {submitted && partyMissing && <span className="field-error">This field is required.</span>}
          </label>
          <label className="field">
            <span className="field-label">
              DO number <em>(optional)</em>
            </span>
            <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Auto, e.g. DO-261130-001" />
          </label>
        </div>

        <div className="order-lines">
          <div className="order-lines-head">
            <h4 className="form-section">Items</h4>
            <span className="muted small">Lots listed earliest expiry first</span>
          </div>
          {checked.map((line, index) => {
            const status = line.lot && expiryStatus(line.lot.expiry_date);
            return (
              <div key={line.key} className="order-line">
                <span className="order-line-no">{index + 1}</span>
                <div className="order-line-body">
                  <ItemPicker
                    options={options}
                    value={line.stockId}
                    onChange={(id) => updateLine(line.key, { stockId: id })}
                    invalid={submitted && !line.lot}
                    placeholder="Search item, lot, department…"
                  />
                  {line.lot && (
                    <div className="order-line-meta">
                      <span>{warehouseName(line.lot.warehouse, warehouses)}</span>
                      <span>{line.lot.lot_no ? `Lot ${line.lot.lot_no}` : "No lot"}</span>
                      <span className={status === "expired" ? "text-danger" : status === "soon" ? "text-warning" : ""}>
                        {line.lot.expiry_date ? `Exp ${formatDate(line.lot.expiry_date)}` : "No expiry"}
                      </span>
                      <span>
                        Available {formatNumber(line.available)} {line.lot.unit}
                      </span>
                    </div>
                  )}
                  {status === "expired" && (
                    <span className="field-error">
                      <AlertTriangle size={12} /> This lot has expired.
                    </span>
                  )}
                  {submitted && !line.lot && <span className="field-error">Choose a lot.</span>}
                  {line.over && (
                    <span className="field-error">
                      Only {formatNumber(line.available)} {line.lot.unit} available
                      {(requested.get(line.lot.id) ?? 0) > Number(line.quantity) ? " across these lines" : ""}.
                    </span>
                  )}
                </div>
                <div className={`input-group order-line-qty ${(submitted && !line.qtyValid) || line.over ? "invalid" : ""}`}>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    placeholder="Qty"
                    aria-label={`Quantity for line ${index + 1}`}
                    value={line.quantity}
                    onChange={(e) => updateLine(line.key, { quantity: e.target.value })}
                  />
                  {line.lot && <span className="input-suffix">{line.lot.unit}</span>}
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove line ${index + 1}`}
                  onClick={() => removeLine(line.key)}
                  disabled={lines.length === 1}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            );
          })}
          <button
            type="button"
            className="btn btn-secondary btn-sm add-line"
            onClick={() => setLines((current) => [...current, newLine()])}
            disabled={lines.length >= 50}
          >
            <Plus size={14} /> Add item
          </button>
        </div>

        <label className="field">
          <span className="field-label">
            Notes <em>(optional)</em>
          </span>
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>

        {error && <div className="alert alert-error">{error}</div>}
      </form>
    </Drawer>
  );
}
