import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Info } from "lucide-react";
import { apiRequest } from "../api.js";
import {
  availableQuantity,
  buildItems,
  expiryStatus,
  formatDate,
  formatNumber,
  realLots,
  warehouseName,
} from "../format.js";
import { movementKinds } from "../movementKinds.js";
import { parseLabel } from "../ocrParse.js";
import ScanButton from "./ScanButton.jsx";
import Drawer from "./Drawer.jsx";
import ItemPicker from "./ItemPicker.jsx";
import { DepartmentSelect, itemOptions, lotOptions } from "./lots.jsx";
import { Spinner } from "./ui.jsx";
import { useFeedback } from "./Feedback.jsx";

// initial: { stockId, itemId, warehouse, lotNo }
export default function MovementDrawer({ kind, stock, warehouses, initial = {}, onClose, onSaved }) {
  const config = movementKinds[kind];
  const incoming = kind === "incoming";
  const { notify } = useFeedback();

  const items = useMemo(() => buildItems(stock), [stock]);
  const lots = useMemo(() => realLots(stock), [stock]);
  const options = useMemo(
    () => (incoming ? itemOptions(items) : lotOptions(stock, warehouses, { requireAvailable: kind !== "transfer" })),
    [incoming, items, stock, warehouses, kind]
  );

  const startLot = lots.find((l) => l.id === initial.stockId);
  const [pickedId, setPickedId] = useState(
    incoming ? initial.itemId ?? startLot?.item_id ?? null : initial.stockId ?? null
  );

  const initialValues = {
    quantity: "",
    warehouse: initial.warehouse ?? startLot?.warehouse ?? warehouses[0]?.code ?? "MAIN",
    lot_no: initial.lotNo ?? startLot?.lot_no ?? "",
    expiry_date: startLot?.expiry_date ?? "",
    location: "",
    to_warehouse: startLot?.warehouse ?? "",
    to_location: "",
  };
  for (const field of config.fields) initialValues[field.name] = field.defaultValue ?? "";

  const [values, setValues] = useState(initialValues);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const update = (name, value) => setValues((current) => ({ ...current, [name]: value }));

  const item = incoming ? items.find((i) => i.id === pickedId) : null;
  const lot = incoming ? null : lots.find((l) => l.id === pickedId) ?? null;
  const unit = item?.unit ?? lot?.unit ?? "";

  // Incoming: the lot this receipt goes into, if it already exists.
  const itemLots = item ? item.lots.filter((l) => l.warehouse === values.warehouse) : [];
  const existingLot = item ? itemLots.find((l) => l.lot_no === values.lot_no.trim()) : null;
  const expiryLocked = Boolean(existingLot?.expiry_date);

  const toWarehouse = values.to_warehouse || lot?.warehouse;
  const relocateOnly = kind === "transfer" && lot && toWarehouse === lot.warehouse;
  const needsQuantity = !relocateOnly;

  const qty = Number(values.quantity);
  const qtyValid = !needsQuantity || (values.quantity !== "" && qty > 0);
  const available = lot ? availableQuantity(lot) : 0;
  const overLimit = lot && needsQuantity && qtyValid && qty > available;
  const missingRequired = config.fields.some((f) => f.required && !String(values[f.name]).trim());
  const sameLocation = relocateOnly && values.to_location.trim() === (lot.location ?? "");
  const missingLocation = relocateOnly && !values.to_location.trim();
  const picked = incoming ? item : lot;

  const locations = useMemo(
    () => [...new Set(lots.map((l) => l.location).filter(Boolean))].sort(),
    [lots]
  );

  async function submit(event) {
    event.preventDefault();
    setSubmitted(true);
    setError("");
    if (!picked || !qtyValid || overLimit || missingRequired || sameLocation || missingLocation) return;

    const body = { ...values };
    if (incoming) {
      body.item_id = item.id;
      if (expiryLocked) body.expiry_date = existingLot.expiry_date;
    } else {
      body.stock_id = lot.id;
    }
    if (kind === "transfer") body.to_warehouse = toWarehouse;

    setSaving(true);
    try {
      const movement = await apiRequest(config.endpoint, { method: "POST", body });
      notify(config.success(movement));
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  function renderPreview() {
    if (incoming) {
      if (!item) return null;
      const onHand = Number(existingLot?.quantity ?? 0);
      return (
        <div className="preview">
          <div>
            <span className="preview-label">Lot on hand</span>
            <strong>
              {formatNumber(onHand)}
              {qtyValid && qty > 0 && (
                <>
                  <ArrowRight size={13} /> {formatNumber(onHand + qty)}
                </>
              )}
            </strong>
          </div>
          <div>
            <span className="preview-label">Item total</span>
            <strong>{formatNumber(item.quantity)} {unit}</strong>
          </div>
          <div>
            <span className="preview-label">Lots in {warehouseName(values.warehouse, warehouses)}</span>
            <strong>{itemLots.length}</strong>
          </div>
        </div>
      );
    }
    if (!lot) return null;
    if (kind === "transfer") {
      return (
        <div className="preview">
          <div>
            <span className="preview-label">From</span>
            <strong>
              {warehouseName(lot.warehouse, warehouses)} · {lot.location ?? "—"}
            </strong>
          </div>
          <ArrowRight size={16} className="preview-arrow" />
          <div>
            <span className="preview-label">To</span>
            <strong>
              {warehouseName(toWarehouse, warehouses)} · {values.to_location.trim() || (relocateOnly ? "?" : "same / any")}
            </strong>
          </div>
          <div>
            <span className="preview-label">Available</span>
            <strong className={overLimit ? "text-danger" : ""}>
              {formatNumber(available)} {unit}
            </strong>
          </div>
        </div>
      );
    }
    const onHand = Number(lot.quantity);
    const effect = config.effect ? config.effect(qtyValid ? qty : 0) : 0;
    return (
      <div className="preview">
        <div>
          <span className="preview-label">On hand</span>
          <strong>
            {formatNumber(onHand)}
            {qtyValid && effect !== 0 && (
              <>
                <ArrowRight size={13} /> {formatNumber(onHand + effect)}
              </>
            )}
          </strong>
        </div>
        <div>
          <span className="preview-label">Available</span>
          <strong className={overLimit ? "text-danger" : ""}>
            {formatNumber(available)}
            {qtyValid && config.reserves && (
              <>
                <ArrowRight size={13} /> {formatNumber(available - qty)}
              </>
            )}
          </strong>
        </div>
        <div>
          <span className="preview-label">Expiry</span>
          <strong>{lot.expiry_date ? formatDate(lot.expiry_date) : "—"}</strong>
        </div>
      </div>
    );
  }

  const lotStatus = lot && expiryStatus(lot.expiry_date);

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
          <span className="field-label">{incoming ? "Item *" : "Stock lot *"}</span>
          <ItemPicker
            options={options}
            value={pickedId}
            onChange={setPickedId}
            invalid={submitted && !picked}
            placeholder={incoming ? "Search item code or name…" : "Search item, lot, department or location…"}
          />
          {submitted && !picked && <span className="field-error">Choose {incoming ? "an item" : "a lot"}.</span>}
          {!incoming && !picked && (
            <span className="field-hint">Listed earliest expiry first (first-expired, first-out).</span>
          )}
        </div>

        {incoming && (
          <>
            <div className="scan-hint">
              <ScanButton
                label="Scan label"
                className="btn btn-sm btn-secondary"
                size={14}
                onText={(text) => {
                  const found = parseLabel(text, items);
                  if (found.item && !item) setPickedId(found.item.id);
                  if (found.lot_no) update("lot_no", found.lot_no);
                  if (found.expiry_date) update("expiry_date", found.expiry_date);
                  const parts = [
                    found.item && !item ? `item ${found.item.item_code}` : null,
                    found.lot_no ? `lot ${found.lot_no}` : null,
                    found.expiry_date ? `expiry ${formatDate(found.expiry_date)}` : null,
                  ].filter(Boolean);
                  notify(
                    parts.length ? `Read ${parts.join(", ")} from the label. Please check.` : "Couldn't find a lot no. or expiry date on the label.",
                    parts.length ? "success" : "error"
                  );
                }}
              />
              <span className="muted small">Photo of the bag / drum label fills lot no. and expiry.</span>
            </div>
            <div className="form-row">
              <label className="field">
                <span className="field-label">Department *</span>
                <DepartmentSelect
                  warehouses={warehouses}
                  value={values.warehouse}
                  onChange={(v) => update("warehouse", v)}
                />
              </label>
              <label className="field">
                <span className="field-label">
                  Lot no. <em>(optional)</em>
                </span>
                <input
                  value={values.lot_no}
                  list="lot-options"
                  placeholder="e.g. L2401"
                  onChange={(e) => {
                    update("lot_no", e.target.value);
                    const match = itemLots.find((l) => l.lot_no === e.target.value.trim());
                    if (match?.expiry_date) update("expiry_date", match.expiry_date);
                  }}
                />
                <datalist id="lot-options">
                  {itemLots.filter((l) => l.lot_no).map((l) => (
                    <option key={l.id} value={l.lot_no} />
                  ))}
                </datalist>
              </label>
            </div>
            <div className="form-row">
              <label className="field">
                <span className="field-label">
                  Expiry date <em>(optional)</em>
                </span>
                <input
                  type="date"
                  value={expiryLocked ? existingLot.expiry_date : values.expiry_date}
                  disabled={expiryLocked}
                  onChange={(e) => update("expiry_date", e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">
                  Location <em>(optional)</em>
                </span>
                <input
                  value={values.location}
                  list="location-options"
                  placeholder={existingLot?.location ?? "e.g. A-1-1"}
                  onChange={(e) => update("location", e.target.value)}
                />
              </label>
            </div>
            {item && (
              <div className="alert alert-info alert-icon">
                <Info size={15} />
                {existingLot
                  ? `Adds to existing ${values.lot_no.trim() ? `lot ${values.lot_no.trim()}` : "stock without lot no."} in ${warehouseName(values.warehouse, warehouses)}${existingLot.expiry_date ? ` (expiry ${formatDate(existingLot.expiry_date)})` : ""}.`
                  : `Creates a new ${values.lot_no.trim() ? `lot ${values.lot_no.trim()}` : "stock line without lot no."} in ${warehouseName(values.warehouse, warehouses)}.`}
              </div>
            )}
          </>
        )}

        {renderPreview()}

        {lotStatus === "expired" && kind !== "scrap" && (
          <div className="alert alert-error alert-icon">
            <AlertTriangle size={15} /> This lot expired on {formatDate(lot.expiry_date)}.
          </div>
        )}

        {kind === "transfer" && lot && (
          <div className="form-row">
            <label className="field">
              <span className="field-label">To department *</span>
              <DepartmentSelect warehouses={warehouses} value={toWarehouse} onChange={(v) => update("to_warehouse", v)} />
            </label>
            <label className="field">
              <span className="field-label">
                {relocateOnly ? "New location *" : "To location"}
                {!relocateOnly && <em> (optional)</em>}
              </span>
              <input
                className={submitted && (missingLocation || sameLocation) ? "invalid" : ""}
                value={values.to_location}
                list="location-options"
                placeholder="e.g. QC-1"
                onChange={(e) => update("to_location", e.target.value)}
              />
              {submitted && missingLocation && <span className="field-error">Enter the new location.</span>}
              {sameLocation && <span className="field-error">Lot is already at this location.</span>}
            </label>
          </div>
        )}
        {relocateOnly && (
          <span className="field-hint">Same department: the whole lot moves to the new location.</span>
        )}

        {needsQuantity && (
          <label className="field">
            <span className="field-label">{config.quantityLabel ?? "Quantity"} *</span>
            <div className={`input-group ${(submitted && !qtyValid) || overLimit ? "invalid" : ""}`}>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={values.quantity}
                onChange={(e) => update("quantity", e.target.value)}
                placeholder="0"
              />
              {unit && <span className="input-suffix">{unit}</span>}
            </div>
            {submitted && !qtyValid && <span className="field-error">Enter a quantity greater than 0.</span>}
            {overLimit && (
              <span className="field-error">
                Only {formatNumber(available)} {unit} available in this lot.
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
                <textarea rows={3} value={values[field.name]} onChange={(e) => update(field.name, e.target.value)} />
              ) : (
                <input
                  className={invalid ? "invalid" : ""}
                  value={values[field.name]}
                  placeholder={field.placeholder}
                  onChange={(e) => update(field.name, e.target.value)}
                />
              )}
              {invalid && <span className="field-error">This field is required.</span>}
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
