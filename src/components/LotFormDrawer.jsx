import { useMemo, useState } from "react";
import { apiRequest } from "../api.js";
import { formatDate, realLots, warehouseName } from "../format.js";
import { parseLabel } from "../ocrParse.js";
import ScanButton from "./ScanButton.jsx";
import Drawer from "./Drawer.jsx";
import { Spinner } from "./ui.jsx";
import { useFeedback } from "./Feedback.jsx";

// Edit one stock lot: lot no., expiry date, location and on-hand quantity.
export default function LotFormDrawer({ lot, stock, warehouses, onClose, onSaved }) {
  const { notify } = useFeedback();
  const [form, setForm] = useState({
    lot_no: lot.lot_no ?? "",
    expiry_date: lot.expiry_date ?? "",
    location: lot.location ?? "",
    quantity: String(lot.quantity ?? 0),
  });
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const locations = useMemo(() => [...new Set(realLots(stock).map((l) => l.location).filter(Boolean))].sort(), [stock]);
  const reserved = Number(lot.reserved_quantity || 0);
  const quantity = Number(form.quantity);
  const qtyError =
    form.quantity === "" || !(quantity >= 0)
      ? "Enter 0 or more."
      : quantity < reserved
        ? `Cannot be below reserved quantity (${reserved}).`
        : null;
  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    setSubmitted(true);
    setError("");
    if (qtyError) return;
    setSaving(true);
    try {
      await apiRequest(`/api/stock/${lot.id}`, {
        method: "PUT",
        body: {
          lot_no: form.lot_no.trim(),
          expiry_date: form.expiry_date || null,
          location: form.location.trim() || null,
          quantity,
        },
      });
      notify(`${lot.item_code} lot updated.`);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Drawer
      title={`Edit lot · ${lot.item_code}`}
      subtitle={`${lot.item_name} · ${warehouseName(lot.warehouse, warehouses)}`}
      onClose={onClose}
      width={440}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="lot-form" className="btn btn-primary" disabled={saving}>
            {saving && <Spinner />}
            Save changes
          </button>
        </>
      }
    >
      <form id="lot-form" className="form" onSubmit={submit} noValidate>
        <div className="scan-hint">
          <ScanButton
            label="Scan label"
            className="btn btn-sm btn-secondary"
            size={14}
            onText={(text) => {
              const found = parseLabel(text);
              setForm((current) => ({
                ...current,
                lot_no: found.lot_no ?? current.lot_no,
                expiry_date: found.expiry_date ?? current.expiry_date,
              }));
              const parts = [found.lot_no && `lot ${found.lot_no}`, found.expiry_date && `expiry ${formatDate(found.expiry_date)}`].filter(Boolean);
              notify(
                parts.length ? `Read ${parts.join(", ")} from the label. Please check.` : "Couldn't find a lot no. or expiry date on the label.",
                parts.length ? "success" : "error"
              );
            }}
          />
          <span className="muted small">Fill lot no. and expiry from a label photo.</span>
        </div>
        <div className="form-row">
          <label className="field">
            <span className="field-label">Lot no.</span>
            <input name="lot_no" value={form.lot_no} onChange={update} placeholder="No lot" />
          </label>
          <label className="field">
            <span className="field-label">Expiry date</span>
            <input name="expiry_date" type="date" value={form.expiry_date} onChange={update} />
          </label>
        </div>
        <label className="field">
          <span className="field-label">Location</span>
          <input name="location" list="lot-location-options" value={form.location} onChange={update} />
          <span className="field-hint">To move stock to another department, use Transfer instead.</span>
        </label>
        <label className="field">
          <span className="field-label">On-hand quantity *</span>
          <div className={`input-group ${submitted && qtyError ? "invalid" : ""}`}>
            <input name="quantity" type="number" inputMode="decimal" min="0" step="any" value={form.quantity} onChange={update} />
            <span className="input-suffix">{lot.unit}</span>
          </div>
          {submitted && qtyError ? (
            <span className="field-error">{qtyError}</span>
          ) : (
            <span className="field-hint">Changes are logged as adjustments in Movement History.</span>
          )}
        </label>
        {reserved > 0 && (
          <div className="alert alert-info">
            {reserved} {lot.unit} reserved by pending outgoing orders.
          </div>
        )}
        <datalist id="lot-location-options">
          {locations.map((l) => <option key={l} value={l} />)}
        </datalist>
        {error && <div className="alert alert-error">{error}</div>}
      </form>
    </Drawer>
  );
}
