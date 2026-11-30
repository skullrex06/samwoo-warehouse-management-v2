import {
  availableQuantity,
  daysUntil,
  expiryStatus,
  fefoSort,
  formatDate,
  formatNumber,
  realLots,
  warehouseName,
} from "../format.js";

export function ExpiryBadge({ date, compact = false }) {
  const status = expiryStatus(date);
  if (!status) return <span className="muted">No expiry</span>;
  const days = daysUntil(date);
  if (status === "expired") {
    return <span className="badge status-expired">Expired {compact ? "" : formatDate(date)}</span>;
  }
  if (status === "soon") {
    return (
      <span className="badge badge-warning" title={formatDate(date)}>
        {compact ? `${days}d left` : `${formatDate(date)} · ${days}d`}
      </span>
    );
  }
  return <span className="nowrap">{formatDate(date)}</span>;
}

export function lotText(row, warehouses) {
  return [warehouseName(row.warehouse, warehouses), row.lot_no ? `Lot ${row.lot_no}` : "No lot"].join(" · ");
}

// Picker options for choosing a specific lot, earliest expiry first.
export function lotOptions(stock, warehouses, { requireAvailable = false } = {}) {
  return realLots(stock)
    .filter((lot) => !requireAvailable || availableQuantity(lot) > 0)
    .sort(fefoSort)
    .map((lot) => {
      const status = expiryStatus(lot.expiry_date);
      return {
        id: lot.id,
        title: `${lot.item_code} — ${lot.item_name}`,
        subtitle: [lotText(lot, warehouses), lot.location].filter(Boolean).join(" · "),
        meta: `${formatNumber(availableQuantity(lot))} ${lot.unit}`,
        metaSub: lot.expiry_date
          ? `${status === "expired" ? "Expired" : "Exp"} ${formatDate(lot.expiry_date)}`
          : "No expiry",
        tone: status === "expired" ? "danger" : status === "soon" ? "warning" : null,
        search: [lot.item_code, lot.item_name, lot.lot_no, lot.location, warehouseName(lot.warehouse, warehouses)]
          .filter(Boolean)
          .join(" "),
      };
    });
}

// Picker options for choosing an item (for receiving stock).
export function itemOptions(items) {
  return items.map((item) => ({
    id: item.id,
    title: item.item_code,
    subtitle: item.item_name,
    meta: `${formatNumber(item.quantity)} ${item.unit}`,
    metaSub: `${item.lots.length} lot${item.lots.length === 1 ? "" : "s"}`,
    search: [item.item_code, item.item_name, item.description].filter(Boolean).join(" "),
  }));
}

export function DepartmentSelect({ warehouses, value, onChange, allowAll = false, className = "", id }) {
  return (
    <select id={id} className={className} value={value} onChange={(e) => onChange(e.target.value)}>
      {allowAll && <option value="">All departments</option>}
      {warehouses.map((w) => (
        <option key={w.code} value={w.code}>
          {w.name}
        </option>
      ))}
    </select>
  );
}
