import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Download,
  PackagePlus,
  PackageSearch,
  Pencil,
  Plus,
  Trash2,
  Truck,
} from "lucide-react";
import { availableQuantity, formatNumber, isLowStock } from "../format.js";
import { Card, EmptyState, RowMenu, SearchInput, Segmented, Toolbar } from "../components/ui.jsx";
import { downloadCsv } from "../csv.js";

const csvColumns = [
  ["Item Code", (i) => i.item_code],
  ["Item Name", (i) => i.item_name],
  ["Description", (i) => i.description],
  ["Location", (i) => i.location],
  ["Unit", (i) => i.unit],
  ["On Hand", (i) => i.quantity],
  ["Reserved", (i) => i.reserved_quantity],
  ["Available", (i) => availableQuantity(i)],
  ["Min Stock", (i) => i.min_stock],
  ["Status", (i) => (Number(i.quantity) <= 0 ? "Out of stock" : isLowStock(i) ? "Low stock" : "OK")],
];

const columns = [
  { key: "item_code", label: "Item" },
  { key: "location", label: "Location" },
  { key: "quantity", label: "On hand", numeric: true },
  { key: "reserved_quantity", label: "Reserved", numeric: true },
  { key: "available", label: "Available", numeric: true },
  { key: "min_stock", label: "Min", numeric: true },
];

function sortValue(item, key) {
  if (key === "available") return availableQuantity(item);
  const value = item[key];
  return typeof value === "number" ? value : String(value ?? "").toLowerCase();
}

export default function StockPage({ stock, loading, filter, setFilter, actions }) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState({ key: "item_code", dir: 1 });

  const counts = {
    all: stock.length,
    low: stock.filter(isLowStock).length,
    out: stock.filter((item) => Number(item.quantity) <= 0).length,
  };

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return stock
      .filter((item) =>
        filter === "low" ? isLowStock(item) : filter === "out" ? Number(item.quantity) <= 0 : true
      )
      .filter(
        (item) =>
          !term ||
          [item.item_code, item.item_name, item.location, item.description].some(
            (field) => field && String(field).toLowerCase().includes(term)
          )
      )
      .sort((a, b) => {
        const x = sortValue(a, sort.key);
        const y = sortValue(b, sort.key);
        return (x > y ? 1 : x < y ? -1 : 0) * sort.dir;
      });
  }, [stock, filter, search, sort]);

  function toggleSort(key) {
    setSort((current) => ({ key, dir: current.key === key ? -current.dir : 1 }));
  }

  return (
    <div className="page">
      <Card padded={false}>
        <div className="card-toolbar">
          <Toolbar>
            <SearchInput value={search} onChange={setSearch} placeholder="Search code, name or location…" />
            <Segmented
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "All", count: counts.all },
                { value: "low", label: "Low stock", count: counts.low },
                { value: "out", label: "Out of stock", count: counts.out },
              ]}
            />
            <button
              className="btn btn-secondary"
              onClick={() => downloadCsv("stock", csvColumns, rows)}
              disabled={rows.length === 0}
            >
              <Download size={15} /> Export CSV
            </button>
          </Toolbar>
        </div>

        {rows.length === 0 ? (
          stock.length === 0 && !loading ? (
            <EmptyState
              icon={PackageSearch}
              title="No stock items yet"
              message="Add your first item to start tracking stock."
              action={
                <button className="btn btn-primary" onClick={() => actions.openStockForm()}>
                  <Plus size={16} /> Add stock item
                </button>
              }
            />
          ) : (
            <EmptyState
              icon={PackageSearch}
              title={loading ? "Loading stock…" : "No matching items"}
              message={loading ? null : "Try a different search or filter."}
            />
          )
        ) : (
          <div className="table-wrap">
            <table className="table table-responsive table-clickable">
              <thead>
                <tr>
                  {columns.map((column) => (
                    <th key={column.key} className={column.numeric ? "num" : ""}>
                      <button className="th-sort" onClick={() => toggleSort(column.key)}>
                        {column.label}
                        {sort.key === column.key &&
                          (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                      </button>
                    </th>
                  ))}
                  <th className="actions"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => {
                  const available = availableQuantity(item);
                  const low = isLowStock(item);
                  const out = Number(item.quantity) <= 0;
                  return (
                    <tr key={item.id} onClick={() => actions.openStockDetail(item)}>
                      <td data-label="Item">
                        <div className="cell-item">
                          <strong>
                            {item.item_code}
                            {out ? (
                              <span className="badge status-cancelled">Out</span>
                            ) : low ? (
                              <span className="badge badge-warning">Low</span>
                            ) : null}
                          </strong>
                          <span>{item.item_name}</span>
                        </div>
                      </td>
                      <td data-label="Location">{item.location ?? <span className="muted">—</span>}</td>
                      <td data-label="On hand" className="num">
                        <span className="nowrap">
                          <strong>{formatNumber(item.quantity)}</strong> <span className="muted">{item.unit}</span>
                        </span>
                      </td>
                      <td data-label="Reserved" className="num">
                        {Number(item.reserved_quantity) ? formatNumber(item.reserved_quantity) : <span className="muted">—</span>}
                      </td>
                      <td data-label="Available" className={`num ${available <= 0 ? "text-danger" : ""}`}>
                        {formatNumber(available)}
                      </td>
                      <td data-label="Min" className="num muted">
                        {Number(item.min_stock) ? formatNumber(item.min_stock) : "—"}
                      </td>
                      <td className="actions" onClick={(event) => event.stopPropagation()}>
                        <div className="row-actions">
                          <button className="btn btn-sm btn-secondary" onClick={() => actions.openMovement("incoming", item.id)}>
                            <PackagePlus size={14} /> Receive
                          </button>
                          <button
                            className="btn btn-sm btn-secondary"
                            onClick={() => actions.openMovement("outgoing", item.id)}
                            disabled={available <= 0}
                          >
                            <Truck size={14} /> Issue
                          </button>
                          <RowMenu
                            label={`More actions for ${item.item_code}`}
                            items={[
                              { label: "Transfer location", icon: ArrowLeftRight, onSelect: () => actions.openMovement("transfer", item.id) },
                              { label: "Scrap / defect", icon: AlertTriangle, onSelect: () => actions.openMovement("scrap", item.id) },
                              { label: "Edit item", icon: Pencil, onSelect: () => actions.openStockForm(item) },
                              actions.canDelete && { label: "Delete item", icon: Trash2, danger: true, onSelect: () => actions.deleteStock(item) },
                            ].filter(Boolean)}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {rows.length > 0 && (
          <div className="card-foot">
            Showing {rows.length} of {stock.length} items · Click a row for details and history
          </div>
        )}
      </Card>
    </div>
  );
}
