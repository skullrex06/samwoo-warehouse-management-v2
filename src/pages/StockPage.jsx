import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ChevronRight,
  Download,
  MapPin,
  PackagePlus,
  PackageSearch,
  Pencil,
  Plus,
  Trash2,
  Truck,
  Upload,
} from "lucide-react";
import {
  availableQuantity,
  buildItems,
  expiryStatus,
  formatNumber,
  isLowStock,
  warehouseName,
} from "../format.js";
import { DepartmentSelect, ExpiryBadge } from "../components/lots.jsx";
import { Card, EmptyState, RowMenu, SearchInput, Segmented, Toolbar } from "../components/ui.jsx";
import { downloadCsv } from "../csv.js";

const columns = [
  { key: "item_code", label: "Item" },
  { key: "warehouse", label: "Department" },
  { key: "lot_no", label: "Lot" },
  { key: "expiry_date", label: "Expiry" },
  { key: "location", label: "Location" },
  { key: "quantity", label: "On hand", numeric: true },
  { key: "reserved_quantity", label: "Reserved", numeric: true },
  { key: "available", label: "Available", numeric: true },
];

function sortValue(row, key) {
  if (key === "available") return availableQuantity(row);
  const value = row[key];
  if (typeof value === "number") return value;
  if (value == null || value === "") return key === "expiry_date" ? "9999" : "￿";
  return String(value).toLowerCase();
}

export default function StockPage({ stock, warehouses, loading, filter, setFilter, actions }) {
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("");
  const [sort, setSort] = useState({ key: "item_code", dir: 1 });

  const items = useMemo(() => buildItems(stock), [stock]);
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const lowItems = useMemo(() => new Set(items.filter(isLowStock).map((i) => i.id)), [items]);
  const outItems = useMemo(() => new Set(items.filter((i) => i.quantity <= 0).map((i) => i.id)), [items]);

  const matchers = {
    all: () => true,
    low: (row) => lowItems.has(row.item_id),
    out: (row) => outItems.has(row.item_id),
    soon: (row) => row.id != null && Number(row.quantity) > 0 && expiryStatus(row.expiry_date) === "soon",
    expired: (row) => row.id != null && Number(row.quantity) > 0 && expiryStatus(row.expiry_date) === "expired",
  };

  const scoped = stock.filter((row) => !department || row.warehouse === department);
  const counts = Object.fromEntries(Object.entries(matchers).map(([key, match]) => [key, scoped.filter(match).length]));

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const match = matchers[filter] ?? matchers.all;
    return scoped
      .filter(match)
      .filter(
        (row) =>
          !term ||
          [row.item_code, row.item_name, row.location, row.lot_no, row.description].some(
            (field) => field && String(field).toLowerCase().includes(term)
          )
      )
      .sort((a, b) => {
        const x = sortValue(a, sort.key);
        const y = sortValue(b, sort.key);
        if (x !== y) return (x > y ? 1 : -1) * sort.dir;
        return String(a.expiry_date ?? "9999").localeCompare(String(b.expiry_date ?? "9999"));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoped, filter, search, sort, lowItems, outItems]);

  const csvColumns = [
    ["Item Code", (r) => r.item_code],
    ["Item Name", (r) => r.item_name],
    ["Department", (r) => (r.warehouse ? warehouseName(r.warehouse, warehouses) : "")],
    ["Lot No", (r) => r.lot_no],
    ["Expiry Date", (r) => r.expiry_date],
    ["Location", (r) => r.location],
    ["Unit", (r) => r.unit],
    ["On Hand", (r) => r.quantity],
    ["Reserved", (r) => r.reserved_quantity],
    ["Available", (r) => availableQuantity(r)],
    ["Item Min Stock", (r) => r.min_stock],
    ["Item Total", (r) => itemById.get(r.item_id)?.quantity],
  ];

  function toggleSort(key) {
    setSort((current) => ({ key, dir: current.key === key ? -current.dir : 1 }));
  }

  const openItem = (row) => actions.openStockDetail(row.item_id);

  // Compact phone list: one row per material, summing the visible lots.
  const compact = useMemo(() => {
    const map = new Map();
    for (const row of rows) {
      let entry = map.get(row.item_id);
      if (!entry) {
        entry = { item_id: row.item_id, item_code: row.item_code, item_name: row.item_name, unit: row.unit, quantity: 0, lots: 0, locations: new Set(), expiry: null };
        map.set(row.item_id, entry);
      }
      if (row.id != null) {
        entry.quantity += Number(row.quantity) || 0;
        entry.lots += 1;
        if (row.location) entry.locations.add(row.location);
        const status = expiryStatus(row.expiry_date);
        if (status === "expired" || (status === "soon" && entry.expiry !== "expired")) entry.expiry = status;
      }
    }
    return [...map.values()];
  }, [rows]);

  return (
    <div className="page">
      <Card padded={false}>
        <div className="card-toolbar">
          <Toolbar>
            <SearchInput value={search} onChange={setSearch} placeholder="Search code, name, lot or location…" />
            <DepartmentSelect
              className="filter-select"
              warehouses={warehouses}
              value={department}
              onChange={setDepartment}
              allowAll
            />
            <div className="toolbar-end">
              <button className="btn btn-secondary" onClick={() => downloadCsv("stock", csvColumns, rows)} disabled={rows.length === 0}>
                <Download size={15} /> Export CSV
              </button>
              {actions.canDelete && (
                <button className="btn btn-secondary" onClick={() => actions.openImport()}>
                  <Upload size={15} /> Import
                </button>
              )}
            </div>
          </Toolbar>
          <div className="toolbar-row">
            <Segmented
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "All", count: counts.all },
                { value: "low", label: "Low stock", count: counts.low },
                { value: "out", label: "Out of stock", count: counts.out },
                { value: "soon", label: "Expiring ≤30d", count: counts.soon },
                { value: "expired", label: "Expired", count: counts.expired },
              ]}
            />
          </div>
        </div>

        {rows.length === 0 ? (
          stock.length === 0 && !loading ? (
            <EmptyState
              icon={PackageSearch}
              title="No items yet"
              message="Add your first item to start tracking stock."
              action={
                actions.canEdit && <button className="btn btn-primary" onClick={() => actions.openItemForm()}>
                  <Plus size={16} /> Add item
                </button>
              }
            />
          ) : (
            <EmptyState
              icon={PackageSearch}
              title={loading ? "Loading stock…" : "No matching stock"}
              message={loading ? null : "Try a different search, department or filter."}
            />
          )
        ) : (
          <>
          <ul className="stock-compact" aria-label="Stock by material">
            {compact.map((entry) => {
              const locations = [...entry.locations];
              return (
                <li key={entry.item_id}>
                  <button type="button" onClick={() => actions.openStockDetail(entry.item_id)}>
                    <span className="sc-main">
                      <span className="sc-code">
                        {entry.item_code}
                        {outItems.has(entry.item_id) ? (
                          <span className="badge status-cancelled">Out</span>
                        ) : lowItems.has(entry.item_id) ? (
                          <span className="badge badge-warning">Low</span>
                        ) : null}
                        {entry.expiry === "expired" ? (
                          <span className="badge status-expired">Expired</span>
                        ) : entry.expiry === "soon" ? (
                          <span className="badge badge-warning">Expiring</span>
                        ) : null}
                      </span>
                      <span className="sc-name">{entry.item_name}</span>
                      <span className="sc-loc">
                        <MapPin size={12} />
                        {locations.length === 0 ? "No location" : locations.length <= 2 ? locations.join(", ") : `${locations.length} locations`}
                        {entry.lots > 1 && <span className="sc-lots">· {entry.lots} lots</span>}
                      </span>
                    </span>
                    <span className="sc-qty">
                      <strong>{entry.lots ? formatNumber(entry.quantity) : "—"}</strong>
                      <small>{entry.unit}</small>
                    </span>
                    <ChevronRight size={16} className="sc-chevron" />
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="table-wrap stock-table-wrap">
            <table className="table table-responsive table-clickable">
              <thead>
                <tr>
                  {columns.map((column) => (
                    <th key={column.key} className={column.numeric ? "num" : ""}>
                      <button className="th-sort" onClick={() => toggleSort(column.key)}>
                        {column.label}
                        {sort.key === column.key && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                      </button>
                    </th>
                  ))}
                  <th className="actions">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const noStock = row.id == null;
                  const available = availableQuantity(row);
                  const item = itemById.get(row.item_id);
                  return (
                    <tr key={row.id ?? `item-${row.item_id}`} onClick={() => openItem(row)}>
                      <td data-label="Item">
                        <div className="cell-item">
                          <strong>
                            {row.item_code}
                            {outItems.has(row.item_id) ? (
                              <span className="badge status-cancelled">Out</span>
                            ) : lowItems.has(row.item_id) ? (
                              <span className="badge badge-warning" title={`Item total ${formatNumber(item.quantity)} / min ${formatNumber(item.min_stock)}`}>
                                Low
                              </span>
                            ) : null}
                          </strong>
                          <span>{row.item_name}</span>
                        </div>
                      </td>
                      {noStock ? (
                        <td data-label="Stock" colSpan={7} className="muted">
                          No stock received yet
                        </td>
                      ) : (
                        <>
                          <td data-label="Department">{warehouseName(row.warehouse, warehouses)}</td>
                          <td data-label="Lot">{row.lot_no || <span className="muted">—</span>}</td>
                          <td data-label="Expiry">
                            <ExpiryBadge date={row.expiry_date} />
                          </td>
                          <td data-label="Location">{row.location ?? <span className="muted">—</span>}</td>
                          <td data-label="On hand" className="num">
                            <span className="nowrap">
                              <strong>{formatNumber(row.quantity)}</strong> <span className="muted">{row.unit}</span>
                            </span>
                          </td>
                          <td data-label="Reserved" className="num">
                            {Number(row.reserved_quantity) ? formatNumber(row.reserved_quantity) : <span className="muted">—</span>}
                          </td>
                          <td data-label="Available" className={`num ${available <= 0 ? "text-danger" : ""}`}>
                            {formatNumber(available)}
                          </td>
                        </>
                      )}
                      <td className="actions" onClick={(event) => event.stopPropagation()}>
                        <div className="row-actions">
                          {noStock ? (
                            actions.canEdit && (
                              <button className="btn btn-sm btn-secondary" onClick={() => actions.openMovement("incoming", { itemId: row.item_id })}>
                                <PackagePlus size={14} /> Receive
                              </button>
                            )
                          ) : (
                            <>
                              {actions.canEdit && (
                                <button
                                  className="btn btn-sm btn-secondary"
                                  onClick={() => actions.openMovement("outgoing", { stockId: row.id })}
                                  disabled={available <= 0}
                                >
                                  <Truck size={14} /> Issue
                                </button>
                              )}
                              <RowMenu
                                label={`More actions for ${row.item_code} ${row.lot_no || ""}`}
                                items={[
                                  actions.canEdit && { label: "Receive into this lot", icon: PackagePlus, onSelect: () => actions.openMovement("incoming", { itemId: row.item_id, warehouse: row.warehouse, lotNo: row.lot_no }) },
                                  actions.canEdit && { label: "Transfer", icon: ArrowLeftRight, onSelect: () => actions.openMovement("transfer", { stockId: row.id }) },
                                  actions.canEdit && { label: "Scrap / defect", icon: AlertTriangle, onSelect: () => actions.openMovement("scrap", { stockId: row.id }) },
                                  actions.canEdit && { label: "Edit lot", icon: Pencil, onSelect: () => actions.openLotForm(row) },
                                  actions.canEdit && { label: "Edit item", icon: Pencil, onSelect: () => actions.openItemForm(item) },
                                  actions.canDelete && { label: "Delete lot", icon: Trash2, danger: true, onSelect: () => actions.deleteLot(row) },
                                ].filter(Boolean)}
                              />
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
        {rows.length > 0 && (
          <div className="card-foot">
            Showing {rows.length} stock line{rows.length === 1 ? "" : "s"} · {items.length} items · Click a row for item details,
            all lots and history
          </div>
        )}
      </Card>
    </div>
  );
}
