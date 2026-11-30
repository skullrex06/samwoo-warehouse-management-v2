import { useMemo, useState } from "react";
import { apiRequest } from "../api.js";
import Drawer from "./Drawer.jsx";
import { Spinner } from "./ui.jsx";
import { useFeedback } from "./Feedback.jsx";

const emptyForm = {
  item_code: "",
  item_name: "",
  description: "",
  unit: "",
  quantity: "",
  min_stock: "",
  location: "",
};

const commonUnits = ["unit", "pcs", "box", "set", "kg", "g", "L", "m", "roll"];

export default function StockFormDrawer({ item, stock, onClose, onSaved }) {
  const editing = Boolean(item);
  const { notify } = useFeedback();
  const [form, setForm] = useState(() => {
    if (!item) return emptyForm;
    const values = {};
    for (const key of Object.keys(emptyForm)) values[key] = item[key] == null ? "" : String(item[key]);
    return values;
  });
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const locations = useMemo(
    () => [...new Set(stock.map((entry) => entry.location).filter(Boolean))].sort(),
    [stock]
  );
  const units = useMemo(
    () => [...new Set([...commonUnits, ...stock.map((entry) => entry.unit).filter(Boolean)])],
    [stock]
  );

  const reserved = Number(item?.reserved_quantity || 0);
  const quantity = Number(form.quantity);
  const errors = {
    item_code: !form.item_code.trim() && "Item code is required.",
    item_name: !form.item_name.trim() && "Item name is required.",
    unit: !form.unit.trim() && "Unit is required.",
    quantity:
      form.quantity === "" || !Number.isFinite(quantity) || quantity < 0
        ? "Enter 0 or more."
        : quantity < reserved && `Cannot be below reserved quantity (${reserved}).`,
    min_stock: form.min_stock !== "" && Number(form.min_stock) < 0 && "Enter 0 or more.",
  };
  const hasErrors = Object.values(errors).some(Boolean);

  function update(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setSubmitted(true);
    setError("");
    if (hasErrors) return;

    setSaving(true);
    try {
      const saved = await apiRequest(editing ? `/api/stock/${item.id}` : "/api/stock", {
        method: editing ? "PUT" : "POST",
        body: {
          item_code: form.item_code.trim(),
          item_name: form.item_name.trim(),
          description: form.description.trim() || null,
          unit: form.unit.trim(),
          quantity,
          reserved_quantity: reserved,
          min_stock: Number(form.min_stock || 0),
          location: form.location.trim() || null,
        },
      });
      notify(editing ? `${saved.item_code} updated.` : `${saved.item_code} added to stock.`);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  const fieldError = (name) =>
    submitted && errors[name] ? <span className="field-error">{errors[name]}</span> : null;
  const invalidClass = (name) => (submitted && errors[name] ? "invalid" : "");

  return (
    <Drawer
      title={editing ? `Edit ${item.item_code}` : "Add stock item"}
      subtitle={
        editing
          ? "Quantity changes are logged as adjustments in Movement History."
          : "Create a new item. Opening quantity is logged in Movement History."
      }
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="stock-form" className="btn btn-primary" disabled={saving}>
            {saving && <Spinner />}
            {editing ? "Save changes" : "Add item"}
          </button>
        </>
      }
    >
      <form id="stock-form" className="form" onSubmit={submit} noValidate>
        <h4 className="form-section">Item details</h4>
        <div className="form-row">
          <label className="field">
            <span className="field-label">Item code *</span>
            <input name="item_code" value={form.item_code} onChange={update} className={invalidClass("item_code")} placeholder="e.g. A-100" />
            {fieldError("item_code")}
          </label>
          <label className="field">
            <span className="field-label">Unit *</span>
            <input name="unit" list="unit-options" value={form.unit} onChange={update} className={invalidClass("unit")} placeholder="pcs / kg / L" />
            {fieldError("unit")}
          </label>
        </div>
        <label className="field">
          <span className="field-label">Item name *</span>
          <input name="item_name" value={form.item_name} onChange={update} className={invalidClass("item_name")} placeholder="e.g. Steel Bolt M8" />
          {fieldError("item_name")}
        </label>
        <label className="field">
          <span className="field-label">Description <em>(optional)</em></span>
          <textarea name="description" rows={2} value={form.description} onChange={update} />
        </label>

        <h4 className="form-section">Quantity & location</h4>
        <div className="form-row">
          <label className="field">
            <span className="field-label">{editing ? "On-hand quantity *" : "Opening quantity *"}</span>
            <input name="quantity" type="number" inputMode="decimal" min="0" step="any" value={form.quantity} onChange={update} className={invalidClass("quantity")} placeholder="0" />
            {fieldError("quantity")}
          </label>
          <label className="field">
            <span className="field-label">Minimum stock</span>
            <input name="min_stock" type="number" inputMode="decimal" min="0" step="any" value={form.min_stock} onChange={update} className={invalidClass("min_stock")} placeholder="0" />
            {fieldError("min_stock") || <span className="field-hint">Alert when quantity drops to this level.</span>}
          </label>
        </div>
        <label className="field">
          <span className="field-label">Location <em>(optional)</em></span>
          <input name="location" list="stock-location-options" value={form.location} onChange={update} placeholder="e.g. A-1-1" />
          {editing && <span className="field-hint">Tip: use Transfer to keep a record of location moves.</span>}
        </label>

        {editing && reserved > 0 && (
          <div className="alert alert-info">
            {reserved} {item.unit} reserved by pending outgoing orders. Reserved quantity is managed from the Outgoing page.
          </div>
        )}

        <datalist id="unit-options">
          {units.map((unit) => <option key={unit} value={unit} />)}
        </datalist>
        <datalist id="stock-location-options">
          {locations.map((location) => <option key={location} value={location} />)}
        </datalist>

        {error && <div className="alert alert-error">{error}</div>}
      </form>
    </Drawer>
  );
}
