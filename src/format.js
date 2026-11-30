export const movementTypeLabels = {
  INCOMING: "Incoming",
  OUTGOING: "Outgoing",
  TRANSFER: "Transfer",
  SCRAP: "Scrap",
  DEFECT: "Defect",
  ADJUSTMENT: "Adjustment",
};

export const statusLabels = {
  PENDING: "Pending",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export function formatNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return number.toLocaleString("en-MY", { maximumFractionDigits: 3 });
}

// D1 stores UTC as "YYYY-MM-DD HH:MM:SS".
export function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(`${String(value).replace(" ", "T")}Z`);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("en-MY", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function availableQuantity(item) {
  return Number(item.quantity || 0) - Number(item.reserved_quantity || 0);
}

export function isLowStock(item) {
  const minStock = Number(item.min_stock);
  return minStock > 0 && Number(item.quantity) <= minStock;
}

export function matchesSearch(movement, search) {
  const term = search.trim().toLowerCase();
  if (!term) return true;
  return [
    movement.item_code,
    movement.item_name,
    movement.reference,
    movement.party,
    movement.reason,
    movement.notes,
    movement.from_location,
    movement.to_location,
  ].some((value) => value && String(value).toLowerCase().includes(term));
}
