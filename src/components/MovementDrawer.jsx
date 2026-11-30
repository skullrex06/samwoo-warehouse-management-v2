import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { apiRequest } from "../api.js";
import { availableQuantity, formatNumber } from "../format.js";
import { movementKinds } from "../movementKinds.js";
import Drawer from "./Drawer.jsx";
import ItemPicker from "./ItemPicker.jsx";
import { Spinner } from "./ui.jsx";
import { useFeedback } from "./Feedback.jsx";

export default function MovementDrawer({ kind, stock, initialStockId, onClose, onSaved }) {
  const config = movementKinds[kind];
  const { notify } = useFeedback();

  const initial = { quantity: "" };
  for (const field of config.fields) initial[field.name] = field.defaultValue ?? "";

  const [stockId, setStockId] = useState(initialStockId ?? null);
  const [values, setValues] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const item = stock.find((entry) => entry.id === stockId) ?? null;
  const locations = useMemo(
    () => [...new Set(stock.map((entry) => entry.location).filter(Boolean))].sort(),
    [stock]
  );

  const qty = Number(values.quantity);
  const qtyValid = config.noQuantity || (values.quantity !== "" && qty > 0);
  const available = item ? availableQuantity(item) : 0;
  const overLimit = item && config.limitToAvailable && qtyValid && qty > available;
  const missingRequired = config.fields.some(
    (field) => field.required && !String(values[field.name]).trim()
  );
  const sameLocation =
    kind === "transfer" && item && values.to_location.trim() === (item.location ?? "");

  function update(name, value) {
    setValues((current) => ({ ...current, [name]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setSubmitted(true);
    setError("");
    if (!item || !qtyValid || overLimit || missingRequired || sameLocation) return;

    setSaving(true);
    try {
      const movement = await apiRequest(config.endpoint, {
        method: "POST",
        body: { ...values, stock_id: item.id },
      });
      notify(config.success(movement));
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  const preview = item && renderPreview();

  function renderPreview() {
    if (kind === "transfer") {
      return (
        <div className="preview">
          <span className="preview-label">Location</span>
          <span className="preview-flow">
            <strong>{item.location ?? "—"}</strong>
            <ArrowRight size={14} />
            <strong>{values.to_location.trim() || "?"}</strong>
          </span>
        </div>
      );
    }
    const onHand = Number(item.quantity);
    const after = qtyValid ? onHand + config.effect(qty) : null;
    const availableAfter = qtyValid && config.reserves ? available - qty : null;
    return (
      <div className="preview">
        <div>
          <span className="preview-label">On hand</span>
          <strong>
            {formatNumber(onHand)}
            {after != null && after !== onHand && (
              <>
                <ArrowRight size={13} /> {formatNumber(after)}
              </>
            )}
          </strong>
        </div>
        <div>
          <span className="preview-label">Available</span>
          <strong className={overLimit ? "text-danger" : ""}>
            {formatNumber(available)}
            {availableAfter != null && (
              <>
                <ArrowRight size={13} /> {formatNumber(availableAfter)}
              </>
            )}
          </strong>
        </div>
        <div>
          <span className="preview-label">Location</span>
          <strong>{item.location ?? "—"}</strong>
        </div>
      </div>
    );
  }

  return (
    <Drawer
      title={config.title}
      subtitle={config.subtitle}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="movement-form" className="btn btn-primary" disabled={saving}>
            {saving && <Spinner />}
            {config.submitLabel}
          </button>
        </>
      }
    >
      <form id="movement-form" className="form" onSubmit={submit} noValidate>
        <div className="field">
          <span className="field-label">Item *</span>
          <ItemPicker
            stock={stock}
            value={stockId}
            onChange={setStockId}
            invalid={submitted && !item}
          />
          {submitted && !item && <span className="field-error">Choose an item.</span>}
        </div>

        {preview}

        {!config.noQuantity && (
          <label className="field">
            <span className="field-label">{config.quantityLabel} *</span>
            <div className={`input-group ${(submitted && !qtyValid) || overLimit ? "invalid" : ""}`}>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={values.quantity}
                onChange={(event) => update("quantity", event.target.value)}
                placeholder="0"
              />
              {item && <span className="input-suffix">{item.unit}</span>}
            </div>
            {submitted && !qtyValid && (
              <span className="field-error">Enter a quantity greater than 0.</span>
            )}
            {overLimit && (
              <span className="field-error">
                Only {formatNumber(available)} {item.unit} available.
              </span>
            )}
          </label>
        )}

        {config.fields.map((field) => {
          const invalid = submitted && field.required && !String(values[field.name]).trim();
          if (field.choices) {
            return (
              <div className="field" key={field.name}>
                <span className="field-label">{field.label}</span>
                <div className="choice-group">
                  {field.choices.map((choice) => (
                    <button
                      type="button"
                      key={choice.value}
                      className={`choice ${values[field.name] === choice.value ? "active" : ""}`}
                      onClick={() => update(field.name, choice.value)}
                    >
                      <strong>{choice.label}</strong>
                      <span>{choice.hint}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          }
          return (
            <label className="field" key={field.name}>
              <span className="field-label">
                {field.label}
                {field.required ? " *" : <em> (optional)</em>}
              </span>
              {field.textarea ? (
                <textarea
                  rows={3}
                  value={values[field.name]}
                  onChange={(event) => update(field.name, event.target.value)}
                />
              ) : (
                <input
                  className={invalid ? "invalid" : ""}
                  value={values[field.name]}
                  placeholder={field.placeholder}
                  list={field.locationList ? "location-options" : undefined}
                  onChange={(event) => update(field.name, event.target.value)}
                />
              )}
              {invalid && <span className="field-error">This field is required.</span>}
              {field.name === "to_location" && sameLocation && (
                <span className="field-error">Item is already at this location.</span>
              )}
            </label>
          );
        })}

        <datalist id="location-options">
          {locations.map((location) => (
            <option key={location} value={location} />
          ))}
        </datalist>

        {error && <div className="alert alert-error">{error}</div>}
      </form>
    </Drawer>
  );
}
