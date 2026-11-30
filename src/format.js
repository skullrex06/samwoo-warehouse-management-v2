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
    movement.lot_no,
    movement.warehouse,
    movement.to_warehouse,
  ].some((value) => value && String(value).toLowerCase().includes(term));
}

export const EXPIRY_SOON_DAYS = 30;

export function warehouseName(code, warehouses = []) {
  if (!code) return "—";
  return warehouses.find((w) => w.code === code)?.name ?? code;
}

// Whole days from today until the date (negative when past). null if no date.
export function daysUntil(date) {
  if (!date) return null;
  const today = new Date();
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const [y, m, d] = String(date).split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - start) / 86400000);
}

// "expired" | "soon" | "ok" | null (no expiry date)
export function expiryStatus(date) {
  const days = daysUntil(date);
  if (days == null) return null;
  if (days < 0) return "expired";
  if (days <= EXPIRY_SOON_DAYS) return "soon";
  return "ok";
}

export function formatDate(date) {
  if (!date) return "—";
  const [y, m, d] = String(date).split("-").map(Number);
  if (!y || !m || !d) return String(date);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-MY", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

// Lots that actually exist (the API also returns items with no lots, id null).
export function realLots(stock) {
  return stock.filter((row) => row.id != null);
}

// Groups stock rows into items with totals across all their lots.
export function buildItems(stock) {
  const map = new Map();
  for (const row of stock) {
    let item = map.get(row.item_id);
    if (!item) {
      item = {
        id: row.item_id,
        item_code: row.item_code,
        item_name: row.item_name,
        description: row.description,
        unit: row.unit,
        min_stock: row.min_stock,
        quantity: 0,
        reserved_quantity: 0,
        lots: [],
      };
      map.set(row.item_id, item);
    }
    if (row.id != null) {
      item.lots.push(row);
      item.quantity += Number(row.quantity) || 0;
      item.reserved_quantity += Number(row.reserved_quantity) || 0;
    }
  }
  return [...map.values()].sort((a, b) => String(a.item_code).localeCompare(String(b.item_code)));
}

// Earliest expiry first; lots without expiry last (first-expired, first-out).
export function fefoSort(a, b) {
  if (a.expiry_date && b.expiry_date) return a.expiry_date.localeCompare(b.expiry_date);
  if (a.expiry_date) return -1;
  if (b.expiry_date) return 1;
  return String(a.item_code).localeCompare(String(b.item_code));
}
