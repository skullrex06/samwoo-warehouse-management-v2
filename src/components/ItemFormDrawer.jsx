import { useMemo, useState } from "react";
import { apiRequest } from "../api.js";
import { realLots } from "../format.js";
import Drawer from "./Drawer.jsx";
import { DepartmentSelect } from "./lots.jsx";
import { Spinner } from "./ui.jsx";
import { useFeedback } from "./Feedback.jsx";

const commonUnits = ["unit", "pcs", "box", "set", "kg", "g", "L", "m", "roll"];

// Create an item (optionally with opening stock) or edit an item's details.
export default function ItemFormDrawer({ item, stock, warehouses, onClose, onSaved }) {
  const editing = Boolean(item);
  const { notify } = useFeedback();
  const [form, setForm] = useState({
    item_code: item?.item_code ?? "",
    item_name: item?.item_name ?? "",
    description: item?.description ?? "",
    unit: item?.unit ?? "",
    min_stock: item?.min_stock ? String(item.min_stock) : "",
    warehouse: warehouses[0]?.code ?? "MAIN",
    lot_no: "",
    expiry_date: "",
    location: "",
    quantity: "",
  });
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const locations = useMemo(() => [...new Set(realLots(stock).map((l) => l.location).filter(Boolean))].sort(), [stock]);
  const units = useMemo(() => [...new Set([...commonUnits, ...stock.map((s) => s.unit).filter(Boolean)])], [stock]);

  const quantity = Number(form.quantity || 0);
  const errors = {
    item_code: !form.item_code.trim() && "Item code is required.",
    item_name: !form.item_name.trim() && "Item name is required.",
    unit: !form.unit.trim() && "Unit is required.",
    min_stock: form.min_stock !== "" && !(Number(form.min_stock) >= 0) && "Enter 0 or more.",
    quantity: !editing && form.quantity !== "" && !(quantity >= 0) && "Enter 0 or more.",
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const set = (name) => (value) => setForm((current) => ({ ...current, [name]: value }));

  async function submit(event) {
    event.preventDefault();
    setSubmitted(true);
    setError("");
    if (hasErrors) return;

    const body = {
      item_code: form.item_code.trim(),
      item_name: form.item_name.trim(),
      description: form.description.trim() || null,
      unit: form.unit.trim(),
      min_stock: Number(form.min_stock || 0),
    };
    const hasOpening = !editing && (quantity > 0 || form.lot_no.trim() || form.expiry_date);
    if (hasOpening) {
      body.opening = {
        warehouse: form.warehouse,
        lot_no: form.lot_no.trim(),
        expiry_date: form.expiry_date || null,
        location: form.location.trim() || null,
        quantity,
      };
    }

    setSaving(true);
    try {
      const saved = await apiRequest(editing ? `/api/items/${item.id}` : "/api/items", {
        method: editing ? "PUT" : "POST",
        body,
      });
      notify(editing ? `${saved.item_code} updated.` : `${saved.item_code} added.`);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  const fieldError = (name) => (submitted && errors[name] ? <span className="field-error">{errors[name]}</span> : null);
  const invalid = (name) => (submitted && errors[name] ? "invalid" : "");

  return (
    <Drawer
      title={editing ? `Edit ${item.item_code}` : "Add item"}
      subtitle={
        editing
          ? "Changes apply to every lot of this item. Use Edit lot for lot, expiry or quantity."
          : "Create the item and, optionally, its opening stock."
      }
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="item-form" className="btn btn-primary" disabled={saving}>
            {saving && <Spinner />}
            {editing ? "Save changes" : "Add item"}
          </button>
        </>
      }
    >
      <form id="item-form" className="form" onSubmit={submit} noValidate>
        <h4 className="form-section">Item details</h4>
        <div className="form-row">
          <label className="field">
            <span className="field-label">Item code *</span>
            <input name="item_code" value={form.item_code} onChange={update} className={invalid("item_code")} placeholder="e.g. A-100" />
            {fieldError("item_code")}
          </label>
          <label className="field">
            <span className="field-label">Unit *</span>
            <input name="unit" list="unit-options" value={form.unit} onChange={update} className={invalid("unit")} placeholder="pcs / kg / L" />
            {fieldError("unit")}
          </label>
        </div>
        <label className="field">
          <span className="field-label">Item name *</span>
          <input name="item_name" value={form.item_name} onChange={update} className={invalid("item_name")} placeholder="e.g. Steel Bolt M8" />
          {fieldError("item_name")}
        </label>
        <label className="field">
          <span className="field-label">
            Description <em>(optional)</em>
          </span>
          <textarea name="description" rows={2} value={form.description} onChange={update} />
        </label>
        <label className="field">
          <span className="field-label">Minimum stock</span>
          <input name="min_stock" type="number" inputMode="decimal" min="0" step="any" value={form.min_stock} onChange={update} className={invalid("min_stock")} placeholder="0" />
          {fieldError("min_stock") || <span className="field-hint">Low-stock alert when the total across all lots drops to this level.</span>}
        </label>

        {!editing && (
          <>
            <h4 className="form-section">Opening stock (optional)</h4>
            <div className="form-row">
              <label className="field">
                <span className="field-label">Department</span>
                <DepartmentSelect warehouses={warehouses} value={form.warehouse} onChange={set("warehouse")} />
              </label>
              <label className="field">
                <span className="field-label">Quantity</span>
                <input name="quantity" type="number" inputMode="decimal" min="0" step="any" value={form.quantity} onChange={update} className={invalid("quantity")} placeholder="0" />
                {fieldError("quantity")}
              </label>
            </div>
            <div className="form-row">
              <label className="field">
                <span className="field-label">Lot no.</span>
                <input name="lot_no" value={form.lot_no} onChange={update} placeholder="e.g. L2401" />
              </label>
              <label className="field">
                <span className="field-label">Expiry date</span>
                <input name="expiry_date" type="date" value={form.expiry_date} onChange={update} />
              </label>
            </div>
            <label className="field">
              <span className="field-label">Location</span>
              <input name="location" list="item-location-options" value={form.location} onChange={update} placeholder="e.g. A-1-1" />
            </label>
          </>
        )}

        <datalist id="unit-options">
          {units.map((u) => <option key={u} value={u} />)}
        </datalist>
        <datalist id="item-location-options">
          {locations.map((l) => <option key={l} value={l} />)}
        </datalist>

        {error && <div className="alert alert-error">{error}</div>}
      </form>
    </Drawer>
  );
}
