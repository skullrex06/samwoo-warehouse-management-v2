import { useState } from "react";
import { availableQuantity, formatNumber } from "../format.js";

// A form for recording a stock movement. `fields` describes the extra inputs
// beside the stock item picker; values are sent to `onSubmit` as one object.
export default function MovementForm({
  title,
  stock,
  fields,
  submitLabel,
  onSubmit,
  onCancel,
  showAvailable = true,
}) {
  const initial = { stock_id: "" };
  for (const field of fields) initial[field.name] = field.defaultValue ?? "";

  const [values, setValues] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const selected = stock.find((item) => String(item.id) === values.stock_id);

  function update(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSubmit({ ...values, stock_id: Number(values.stock_id) });
    } catch (err) {
      setError(err.message || "Gagal menyimpan.");
      setSaving(false);
    }
  }

  return (
    <form className="stock-form" onSubmit={submit}>
      <h3 className="form-title">{title}</h3>

      <label className="span-2">
        Stock Item *
        <select name="stock_id" value={values.stock_id} onChange={update} required>
          <option value="">— Pilih item —</option>
          {stock.map((item) => (
            <option key={item.id} value={item.id}>
              {item.item_code} — {item.item_name}
              {item.location ? ` @ ${item.location}` : ""}
            </option>
          ))}
        </select>
      </label>

      {selected && (
        <div className="item-summary span-2">
          <span>
            On hand <strong>{formatNumber(selected.quantity)}</strong>
          </span>
          {showAvailable && (
            <span>
              Available <strong>{formatNumber(availableQuantity(selected))}</strong>
            </span>
          )}
          <span>
            Unit <strong>{selected.unit}</strong>
          </span>
          <span>
            Location <strong>{selected.location ?? "—"}</strong>
          </span>
        </div>
      )}

      {fields.map((field) => (
        <label key={field.name} className={field.wide ? "span-2" : ""}>
          {field.label}
          {field.required ? " *" : ""}
          {field.options ? (
            <select
              name={field.name}
              value={values[field.name]}
              onChange={update}
              required={field.required}
            >
              {field.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              name={field.name}
              type={field.type ?? "text"}
              min={field.type === "number" ? "0" : undefined}
              step={field.type === "number" ? "any" : undefined}
              placeholder={field.placeholder}
              value={values[field.name]}
              onChange={update}
              required={field.required}
            />
          )}
        </label>
      ))}

      {error && <p className="error-message">{error}</p>}

      <div className="form-actions">
        <button type="submit" className="refresh-button" disabled={saving}>
          {saving ? "Saving…" : submitLabel}
        </button>
        <button type="button" className="secondary-button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
