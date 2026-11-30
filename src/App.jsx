import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Package,
  Truck,
  Boxes,
  ArrowLeftRight,
  History,
  AlertTriangle,
  Menu,
  RefreshCw,
  Pencil,
  Trash2,
} from "lucide-react";
import { API_URL, apiRequest } from "./api.js";
import { isLowStock } from "./format.js";
import MovementTable from "./components/MovementTable.jsx";
import IncomingPage from "./pages/IncomingPage.jsx";
import OutgoingPage from "./pages/OutgoingPage.jsx";
import TransfersPage from "./pages/TransfersPage.jsx";
import ScrapPage from "./pages/ScrapPage.jsx";
import HistoryPage from "./pages/HistoryPage.jsx";

const movementPages = {
  Incoming: IncomingPage,
  Outgoing: OutgoingPage,
  Transfers: TransfersPage,
  "Movement History": HistoryPage,
  "Scrap & Defect": ScrapPage,
};

const navigation = [
  { label: "Dashboard", icon: LayoutDashboard },
  { label: "Stock", icon: Package },
  { label: "Outgoing", icon: Truck },
  { label: "Incoming", icon: Boxes },
  { label: "Transfers", icon: ArrowLeftRight },
  { label: "Movement History", icon: History },
  { label: "Scrap & Defect", icon: AlertTriangle },
];

const emptyStockForm = {
  item_code: "",
  item_name: "",
  description: "",
  unit: "",
  quantity: "",
  reserved_quantity: "0",
  min_stock: "0",
  location: "",
};

const stockColumns = [
  { key: "item_code", label: "Item Code" },
  { key: "item_name", label: "Item Name" },
  { key: "description", label: "Description" },
  { key: "unit", label: "Unit" },
  { key: "quantity", label: "Quantity", numeric: true },
  { key: "reserved_quantity", label: "Reserved", numeric: true },
  { key: "available", label: "Available", numeric: true },
  { key: "min_stock", label: "Min Stock", numeric: true },
  { key: "location", label: "Location" },
];

function stockCellValue(item, key) {
  if (key === "available") {
    return Number(item.quantity || 0) - Number(item.reserved_quantity || 0);
  }
  return item[key];
}

function stockToForm(item) {
  const form = {};
  for (const key of Object.keys(emptyStockForm)) {
    form[key] = item[key] == null ? "" : String(item[key]);
  }
  return form;
}

export default function App() {
  const [activePage, setActivePage] = useState("Dashboard");
  const [menuOpen, setMenuOpen] = useState(false);

  const [stock, setStock] = useState([]);
  const [loadingStock, setLoadingStock] = useState(false);
  const [stockError, setStockError] = useState("");

  const [showAddStock, setShowAddStock] = useState(false);
  const [savingStock, setSavingStock] = useState(false);
  const [addStockError, setAddStockError] = useState("");
  const [stockForm, setStockForm] = useState(emptyStockForm);
  const [editingId, setEditingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const [movements, setMovements] = useState([]);
  const [loadingMovements, setLoadingMovements] = useState(false);
  const [movementsError, setMovementsError] = useState("");

  async function loadMovements() {
    setLoadingMovements(true);
    setMovementsError("");
    try {
      const data = await apiRequest("/api/movements?limit=1000");
      setMovements(Array.isArray(data) ? data : []);
    } catch (error) {
      setMovementsError(error.message || "Gagal mendapatkan rekod pergerakan.");
    } finally {
      setLoadingMovements(false);
    }
  }

  async function reloadAll() {
    await Promise.all([loadStock(), loadMovements()]);
  }

  async function loadStock() {
    setLoadingStock(true);
    setStockError("");

    try {
      const response = await fetch(`${API_URL}/api/stock`);
      const result = await response.json();

      if (!response.ok || result.success !== true) {
        throw new Error(result.error || "Gagal mendapatkan data stok.");
      }

      setStock(Array.isArray(result.data) ? result.data : []);
    } catch (error) {
      setStockError(
        error.message || "Tidak dapat menyambung ke API. Cuba lagi."
      );
    } finally {
      setLoadingStock(false);
    }
  }

  function updateStockForm(event) {
    const { name, value } = event.target;

    setStockForm((current) => ({
      ...current,
      [name]: value,
    }));
  }

  function openAddStock() {
    setEditingId(null);
    setStockForm(emptyStockForm);
    setAddStockError("");
    setShowAddStock(true);
  }

  function openEditStock(item) {
    setEditingId(item.id);
    setStockForm(stockToForm(item));
    setAddStockError("");
    setShowAddStock(true);
  }

  function closeStockForm() {
    setShowAddStock(false);
    setEditingId(null);
    setStockForm(emptyStockForm);
    setAddStockError("");
  }

  async function deleteStock(item) {
    const confirmed = window.confirm(
      `Padam stok ${item.item_code} (${item.item_name})? Tindakan ini tidak boleh dibatalkan.`
    );
    if (!confirmed) return;

    setDeletingId(item.id);
    setStockError("");

    try {
      const response = await fetch(`${API_URL}/api/stock/${item.id}`, {
        method: "DELETE",
      });
      const result = await response.json();

      if (!response.ok || result.success !== true) {
        throw new Error(result.error || "Gagal memadam stok.");
      }

      if (editingId === item.id) closeStockForm();
      await reloadAll();
    } catch (error) {
      setStockError(error.message || "Tidak dapat memadam stok.");
    } finally {
      setDeletingId(null);
    }
  }

  async function saveStock(event) {
    event.preventDefault();
    setSavingStock(true);
    setAddStockError("");

    const payload = {
      item_code: stockForm.item_code.trim(),
      item_name: stockForm.item_name.trim(),
      description: stockForm.description.trim() || null,
      unit: stockForm.unit.trim(),
      quantity: Number(stockForm.quantity),
      reserved_quantity: Number(stockForm.reserved_quantity || 0),
      min_stock: Number(stockForm.min_stock || 0),
      location: stockForm.location.trim() || null,
    };

    const invalid =
      !payload.item_code ||
      !payload.item_name ||
      !payload.unit ||
      stockForm.quantity === "" ||
      !Number.isFinite(payload.quantity) ||
      payload.quantity < 0 ||
      !Number.isFinite(payload.reserved_quantity) ||
      payload.reserved_quantity < 0 ||
      !Number.isFinite(payload.min_stock) ||
      payload.min_stock < 0 ||
      payload.reserved_quantity > payload.quantity;

    if (invalid) {
      setAddStockError(
        "Semak medan wajib, pastikan kuantiti ialah nombor 0 atau lebih, dan reserved tidak melebihi quantity."
      );
      setSavingStock(false);
      return;
    }

    try {
      const isEditing = editingId != null;
      const response = await fetch(
        isEditing ? `${API_URL}/api/stock/${editingId}` : `${API_URL}/api/stock`,
        {
        method: isEditing ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        }
      );

      const result = await response.json();

      if (!response.ok || result.success !== true) {
        throw new Error(result.error || "Gagal menyimpan stok.");
      }

      closeStockForm();
      await reloadAll();
    } catch (error) {
      setAddStockError(error.message || "Tidak dapat menyimpan stok.");
    } finally {
      setSavingStock(false);
    }
  }

  useEffect(() => {
    reloadAll();
  }, []);

  const lowStockItems = stock.filter(isLowStock);
  const pendingOutgoing = movements.filter(
    (m) => m.movement_type === "OUTGOING" && m.status === "PENDING"
  );
  const monthPrefix = new Date().toISOString().slice(0, 7);
  const incomingThisMonth = movements.filter(
    (m) => m.movement_type === "INCOMING" && String(m.created_at).startsWith(monthPrefix)
  );
  const MovementPage = movementPages[activePage];

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">SW</div>
          <div>
            <strong>Samwoo</strong>
            <span>Warehouse System</span>
          </div>
        </div>

        <nav>
          {navigation.map(({ label, icon: Icon }) => (
            <button
              key={label}
              className={`nav-item ${activePage === label ? "active" : ""}`}
              onClick={() => {
                setActivePage(label);
                setMenuOpen(false);
              }}
            >
              <Icon size={18} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">Warehouse Management</div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button
            className="menu-button"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="Toggle menu"
          >
            <Menu size={20} />
          </button>

          <div>
            <span className="eyebrow">SAMWOO WAREHOUSE</span>
            <h1>{activePage}</h1>
          </div>

          <div className="user-badge">Admin</div>
        </header>

        <section className="page-content">
          {activePage === "Dashboard" && (
            <>
              <div className="welcome">
                <div>
                  <h2>Warehouse Overview</h2>
                  <p>Monitor stock and warehouse activity.</p>
                </div>
                <span className="status-pill">
                  {stockError ? "API error" : loadingStock ? "Connecting…" : "API connected"}
                </span>
              </div>

              <div className="stats-grid">
                <article className="stat-card">
                  <span>Total Stock Items</span>
                  <strong>{loadingStock ? "…" : stock.length}</strong>
                  <small>Records returned by the stock API</small>
                </article>

                <article className="stat-card">
                  <span>Pending Outgoing</span>
                  <strong>{loadingMovements ? "…" : pendingOutgoing.length}</strong>
                  <small>Orders reserved, awaiting dispatch</small>
                </article>

                <article className="stat-card">
                  <span>Incoming This Month</span>
                  <strong>{loadingMovements ? "…" : incomingThisMonth.length}</strong>
                  <small>Receiving records this month</small>
                </article>

                <article className="stat-card">
                  <span>Low Stock Items</span>
                  <strong>{loadingStock ? "…" : lowStockItems.length}</strong>
                  <small>Quantity at or below minimum stock</small>
                </article>
              </div>

              {lowStockItems.length > 0 && (
                <article className="panel">
                  <h3>Low Stock Alerts</h3>
                  <ul className="alert-list">
                    {lowStockItems.slice(0, 8).map((item) => (
                      <li key={item.id}>
                        <strong>{item.item_code}</strong> {item.item_name}
                        <span>
                          {item.quantity} / min {item.min_stock} {item.unit}
                        </span>
                      </li>
                    ))}
                  </ul>
                </article>
              )}

              <article className="panel">
                <h3>Recent Activity</h3>
                {movementsError && <p className="error-message">{movementsError}</p>}
                <MovementTable
                  movements={movements.slice(0, 8)}
                  columns={["date", "type", "item", "quantity", "change", "status"]}
                  emptyMessage={
                    loadingMovements ? "Loading…" : "Belum ada pergerakan stok direkodkan."
                  }
                />
              </article>
            </>
          )}

          {activePage === "Stock" && (
            <article className="panel">
              <div className="stock-heading">
                <div>
                  <h2>Stock Records</h2>
                  <p className="empty-state">
                    {stock.length} record(s) retrieved from the database.
                  </p>
                </div>

                <div className="stock-actions">
                  <button
                    className="refresh-button"
                    onClick={showAddStock ? closeStockForm : openAddStock}
                  >
                    {showAddStock ? "Cancel" : "Add Stock"}
                  </button>

                  <button
                    className="refresh-button"
                    onClick={loadStock}
                    disabled={loadingStock}
                  >
                    <RefreshCw size={16} />
                    {loadingStock ? "Loading…" : "Refresh"}
                  </button>
                </div>
              </div>

              {showAddStock && (
                <form className="stock-form" onSubmit={saveStock}>
                  <h3 className="form-title">
                    {editingId != null
                      ? `Edit Stock: ${stockForm.item_code}`
                      : "Add New Stock"}
                  </h3>

                  <label>
                    Item Code *
                    <input
                      name="item_code"
                      value={stockForm.item_code}
                      onChange={updateStockForm}
                      required
                    />
                  </label>

                  <label>
                    Item Name *
                    <input
                      name="item_name"
                      value={stockForm.item_name}
                      onChange={updateStockForm}
                      required
                    />
                  </label>

                  <label>
                    Description
                    <input
                      name="description"
                      value={stockForm.description}
                      onChange={updateStockForm}
                    />
                  </label>

                  <label>
                    Unit *
                    <input
                      name="unit"
                      placeholder="kg / g / unit"
                      value={stockForm.unit}
                      onChange={updateStockForm}
                      required
                    />
                  </label>

                  <label>
                    Quantity *
                    <input
                      type="number"
                      min="0"
                      step="any"
                      name="quantity"
                      value={stockForm.quantity}
                      onChange={updateStockForm}
                      required
                    />
                  </label>

                  <label>
                    Reserved Quantity
                    <input
                      type="number"
                      min="0"
                      step="any"
                      name="reserved_quantity"
                      value={stockForm.reserved_quantity}
                      onChange={updateStockForm}
                      disabled={editingId != null}
                      title={
                        editingId != null
                          ? "Dikawal oleh pesanan Outgoing yang pending"
                          : undefined
                      }
                    />
                  </label>

                  <label>
                    Minimum Stock
                    <input
                      type="number"
                      min="0"
                      step="any"
                      name="min_stock"
                      value={stockForm.min_stock}
                      onChange={updateStockForm}
                    />
                  </label>

                  <label>
                    Location
                    <input
                      name="location"
                      value={stockForm.location}
                      onChange={updateStockForm}
                      placeholder="Contoh: A-1-1"
                    />
                  </label>

                  {addStockError && (
                    <p className="error-message">{addStockError}</p>
                  )}

                  <button
                    type="submit"
                    className="refresh-button"
                    disabled={savingStock}
                  >
                    {savingStock
                      ? "Saving…"
                      : editingId != null
                        ? "Update Stock"
                        : "Save Stock"}
                  </button>
                </form>
              )}

              {stockError && (
                <p className="error-message">{stockError}</p>
              )}

              {loadingStock ? (
                <p className="empty-state">Loading stock records…</p>
              ) : stockError ? null : stock.length === 0 ? (
                <p className="empty-state">
                  Tiada rekod stok dalam database buat masa ini.
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        {stockColumns.map((column) => (
                          <th
                            key={column.key}
                            className={column.numeric ? "numeric" : ""}
                          >
                            {column.label}
                          </th>
                        ))}
                        <th className="actions-col">Actions</th>
                      </tr>
                    </thead>

                    <tbody>
                      {stock.map((item, index) => (
                        <tr
                          key={item.id ?? index}
                          className={isLowStock(item) ? "low-stock-row" : ""}
                        >
                          {stockColumns.map((column) => {
                            const value = stockCellValue(item, column.key);
                            return (
                              <td
                                key={column.key}
                                className={column.numeric ? "numeric" : ""}
                              >
                                {value == null || value === "" ? "—" : String(value)}
                                {column.key === "quantity" && isLowStock(item) && (
                                  <span className="low-badge">Low</span>
                                )}
                              </td>
                            );
                          })}
                          <td className="actions-col">
                            <div className="row-actions">
                              <button
                                className="icon-button"
                                onClick={() => openEditStock(item)}
                                aria-label={`Edit ${item.item_code}`}
                                title="Edit"
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                className="icon-button danger"
                                onClick={() => deleteStock(item)}
                                disabled={deletingId === item.id}
                                aria-label={`Delete ${item.item_code}`}
                                title="Delete"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          )}

          {MovementPage && (
            <MovementPage
              stock={stock}
              movements={movements}
              loading={loadingMovements || loadingStock}
              error={movementsError || stockError}
              onRefresh={reloadAll}
              onChanged={reloadAll}
            />
          )}
        </section>
      </main>
    </div>
  );
}
