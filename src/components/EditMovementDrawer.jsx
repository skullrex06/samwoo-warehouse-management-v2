import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { apiRequest } from "../api.js";
import { formatDate, formatDateTime, formatNumber, movementTypeLabels, warehouseName } from "../format.js";
import Drawer from "./Drawer.jsx";
import { Spinner } from "./ui.jsx";
import { useFeedback } from "./Feedback.jsx";

// How a record changes its lot, per unit of quantity.
function effectOf(m) {
  if (m.movement_type === "INCOMING") return { onHand: 1, reserved: 0 };
  if (m.movement_type === "SCRAP" || m.movement_type === "DEFECT") return { onHand: -1, reserved: 0 };
  if (m.movement_type === "OUTGOING" && m.status === "PENDING") return { onHand: 0, reserved: 1 };
  if (m.movement_type === "OUTGOING" && m.status === "COMPLETED") return { onHand: -1, reserved: 0 };
  return { onHand: 0, reserved: 0 };
}

// Admin: edit quantity and details of an Incoming / Outgoing / Scrap / Defect record.
export default function EditMovementDrawer({ movement, stock, warehouses, onClose, onSaved }) {
  const { notify } = useFeedback();
  const scrapLike = movement.movement_type === "SCRAP" || movement.movement_type === "DEFECT";
  const outgoing = movement.movement_type === "OUTGOING";
  const cancelled = movement.status === "CANCELLED";
  const [form, setForm] = useState({
    quantity: String(movement.quantity),
    type: movement.movement_type,
    party: movement.party ?? "",
    reference: movement.reference ?? "",
    reason: movement.reason ?? "",
    notes: movement.notes ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (name) => (event) => setForm((current) => ({ ...current, [name]: event.target.value }));

  const lot = stock.find((row) => row.id === movement.stock_id) ?? null;
  const qty = Number(form.quantity);
  const qtyValid = form.quantity !== "" && qty > 0;
  const delta = qtyValid ? qty - Number(movement.quantity) : 0;
  const effect = effectOf(movement);
  const onHandAfter = lot ? Number(lot.quantity) + effect.onHand * delta : null;
  const reservedAfter = lot ? Number(lot.reserved_quantity) + effect.reserved * delta : null;
  const problem =
    !qtyValid
      ? "Enter a quantity greater than 0."
      : lot && delta !== 0 && (onHandAfter < 0 || onHandAfter < reservedAfter - 1e-9)
        ? `Not enough stock for this change (on hand ${formatNumber(lot.quantity)}, reserved ${formatNumber(lot.reserved_quantity)} ${lot.unit}).`
        : !lot && delta !== 0
          ? "This record's lot no longer exists, so its quantity can't be changed."
          : outgoing && !form.party.trim()
            ? "Customer / destination is required."
            : scrapLike && !form.reason.trim()
              ? "Reason is required."
              : null;

  async function submit(event) {
    event.preventDefault();
    if (problem) return setError(problem);
    setSaving(true);
    setError("");
    try {
      const body = {
        quantity: qty,
        party: form.party,
        reference: form.reference,
        notes: form.notes,
      };
      if (scrapLike) {
        body.type = form.type;
        body.reason = form.reason;
      }
      await apiRequest(`/api/movements/${movement.id}`, { method: "PUT", body });
      notify("Record updated.");
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  const partyLabel = outgoing ? "Customer / destination *" : "Supplier";
  const statusLabel = outgoing ? { PENDING: "Pending", COMPLETED: "Dispatched", CANCELLED: "Cancelled" }[movement.status] : null;

  return (
    <Drawer
      title={`Edit ${movementTypeLabels[movement.movement_type] ?? "record"}`}
      subtitle={`${movement.item_code} · ${movement.item_name} · ${formatDateTime(movement.created_at)}`}
      onClose={onClose}
      width={460}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="edit-movement-form" className="btn btn-primary" disabled={saving}>
            {saving && <Spinner />}
            Save changes
          </button>
        </>
      }
    >
      <form id="edit-movement-form" className="form" onSubmit={submit} noValidate>
        <div className="preview">
          <div>
            <span className="preview-label">Department</span>
            <strong>{warehouseName(movement.warehouse, warehouses)}</strong>
          </div>
          <div>
            <span className="preview-label">Lot</span>
            <strong>{movement.lot_no ?? "—"}</strong>
          </div>
          <div>
            <span className="preview-label">Expiry</span>
            <strong>{movement.expiry_date ? formatDate(movement.expiry_date) : "—"}</strong>
          </div>
          {statusLabel && (
            <div>
              <span className="preview-label">Status</span>
              <strong>{statusLabel}</strong>
            </div>
          )}
        </div>

        <label className="field">
          <span className="field-label">Quantity *</span>
          <div className={`input-group ${problem && !qtyValid ? "invalid" : ""}`}>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={form.quantity}
              onChange={set("quantity")}
              disabled={cancelled}
              data-autofocus
            />
            <span className="input-suffix">{movement.unit}</span>
          </div>
          {cancelled ? (
            <span className="field-hint">Cancelled orders: only the details below can be changed.</span>
          ) : lot && delta !== 0 ? (
            <span className="field-hint">
              Lot on hand {formatNumber(lot.quantity)} <ArrowRight size={11} /> {formatNumber(onHandAfter)}
              {effect.reserved ? ` · reserved ${formatNumber(lot.reserved_quantity)} → ${formatNumber(reservedAfter)}` : ""} {lot.unit}
            </span>
          ) : (
            <span className="field-hint">Changing the quantity updates the lot's stock automatically.</span>
          )}
        </label>

        {scrapLike && (
          <div className="field">
            <span className="field-label">Type</span>
            <div className="choice-group">
              {[
                ["DEFECT", "Defect", "Damaged or faulty"],
                ["SCRAP", "Scrap", "Disposed / written off"],
              ].map(([value, label, hint]) => (
                <button
                  type="button"
                  key={value}
                  className={`choice ${form.type === value ? "active" : ""}`}
                  onClick={() => setForm((c) => ({ ...c, type: value }))}
                >
                  <strong>{label}</strong>
                  <span>{hint}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {!scrapLike && (
          <label className="field">
            <span className="field-label">{partyLabel}</span>
            <input value={form.party} onChange={set("party")} />
          </label>
        )}
        {scrapLike && (
          <label className="field">
            <span className="field-label">Reason *</span>
            <input value={form.reason} onChange={set("reason")} />
          </label>
        )}
        <label className="field">
          <span className="field-label">{outgoing ? "DO number" : movement.movement_type === "INCOMING" ? "PO / DO number" : "Reference"}</span>
          <input value={form.reference} onChange={set("reference")} />
        </label>
        <label className="field">
          <span className="field-label">Notes</span>
          <textarea rows={2} value={form.notes} onChange={set("notes")} />
        </label>

        {movement.updated_by && (
          <p className="muted small">
            Last edited by {movement.updated_by} · {formatDateTime(movement.updated_at)}
          </p>
        )}
        {error && <div className="alert alert-error">{error}</div>}
      </form>
    </Drawer>
  );
}
