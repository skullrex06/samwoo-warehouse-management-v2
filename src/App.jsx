import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  History,
  KeyRound,
  Monitor,
  Moon,
  Sun,
  LogOut,
  Users,
  LayoutDashboard,
  Menu,
  Package,
  PackagePlus,
  Plus,
  Printer,
  RefreshCw,
  ScanLine,
  Truck,
  XCircle,
  Pencil,
  Trash2,
} from "lucide-react";
import { apiRequest } from "./api.js";
import { buildItems, isLowStock, warehouseName } from "./format.js";
import { useAuth } from "./auth.jsx";
import UsersPage, { initials } from "./pages/UsersPage.jsx";
import CountsPage, { NewCountDrawer } from "./pages/CountsPage.jsx";
import { ChangePasswordDrawer, UserFormDrawer } from "./components/UserDrawers.jsx";
import { useFeedback } from "./components/Feedback.jsx";
import MovementDrawer from "./components/MovementDrawer.jsx";
import ItemFormDrawer from "./components/ItemFormDrawer.jsx";
import LotFormDrawer from "./components/LotFormDrawer.jsx";
import ImportDrawer from "./components/ImportDrawer.jsx";
import OutgoingDrawer from "./components/OutgoingDrawer.jsx";
import ScanReceiveDrawer from "./components/ScanReceiveDrawer.jsx";
import EditMovementDrawer from "./components/EditMovementDrawer.jsx";
import OutgoingPage from "./pages/OutgoingPage.jsx";
import PrintPage from "./pages/PrintPage.jsx";
import StockDetailDrawer from "./components/StockDetailDrawer.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import StockPage from "./pages/StockPage.jsx";
import MovementListPage from "./pages/MovementListPage.jsx";
import Logo from "./components/Logo.jsx";
import { getThemePreference, resolveTheme, setThemePreference } from "./theme.js";

const routes = [
  { slug: "dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Overview", subtitle: "Warehouse overview at a glance" },
  { slug: "stock", label: "Stock", icon: Package, group: "Inventory", subtitle: "Items, quantities and locations", adminAction: true, primary: { label: "Add item", run: (a) => a.openItemForm() } },
  { slug: "counts", label: "Stock Count", icon: ClipboardCheck, group: "Inventory", subtitle: "Count physical stock and correct differences", adminAction: true, primary: { label: "New count", run: (a) => a.openNewCount() } },
  { slug: "history", label: "Movement History", icon: History, group: "Inventory", subtitle: "Every stock change, newest first" },
  { slug: "incoming", label: "Incoming", icon: PackagePlus, group: "Operations", subtitle: "Goods received into the warehouse", adminAction: true, primary: { label: "Receive stock", run: (a) => a.openMovement("incoming") } },
  { slug: "outgoing", label: "Outgoing", icon: Truck, group: "Operations", subtitle: "Orders reserved and dispatched to customers", adminAction: true, primary: { label: "New outgoing", run: (a) => a.openMovement("outgoing") } },
  { slug: "transfers", label: "Transfers", icon: ArrowLeftRight, group: "Operations", subtitle: "Stock moves between departments and locations", adminAction: true, primary: { label: "New transfer", run: (a) => a.openMovement("transfer") } },
  { slug: "scrap", label: "Scrap & Defect", icon: AlertTriangle, group: "Operations", subtitle: "Damaged and written-off stock", adminAction: true, primary: { label: "Record scrap / defect", run: (a) => a.openMovement("scrap") } },
  { slug: "users", label: "Users", icon: Users, group: "Admin", adminOnly: true, subtitle: "Team accounts and access", primary: { label: "Add user", run: (a) => a.openUserForm() } },
];
const EDITABLE_TYPES = ["INCOMING", "OUTGOING", "SCRAP", "DEFECT"];
const groups = ["Overview", "Inventory", "Operations", "Admin"];

function ThemeToggle({ theme, onChange }) {
  const dark = theme === "dark";
  return (
    <button
      className="icon-btn theme-toggle"
      onClick={() => onChange(dark ? "light" : "dark")}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
    >
      {dark ? <Sun size={19} /> : <Moon size={19} />}
    </button>
  );
}

function UserMenu({ user, onChangePassword, onSignOut, themePref, onTheme }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (event) => !ref.current?.contains(event.target) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div className="user-menu" ref={ref}>
      <button className="user-trigger" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open}>
        <span className="avatar">{initials(user.name)}</span>
        <ChevronDown size={14} className="hide-sm" />
      </button>
      {open && (
        <div className="menu menu-anchored" role="menu">
          <div className="menu-header">
            <strong>{user.name}</strong>
            <span>
              @{user.username} · {user.role === "ADMIN" ? "Admin" : "Staff"}
            </span>
          </div>
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onTheme("system");
            }}
          >
            <Monitor size={15} /> {themePref === "system" ? "Following device theme ✓" : "Follow device theme"}
          </button>
          <button role="menuitem" onClick={() => { setOpen(false); onChangePassword(); }}>
            <KeyRound size={15} /> Change password
          </button>
          <button role="menuitem" className="danger" onClick={() => { setOpen(false); onSignOut(); }}>
            <LogOut size={15} /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

function readHash() {
  const [path, query = ""] = window.location.hash.replace(/^#\/?/, "").split("?");
  const params = Object.fromEntries(new URLSearchParams(query));
  if (path === "print") return { slug: "print", params };
  const route = routes.find((r) => r.slug === path) ?? routes[0];
  return { slug: route.slug, params };
}

function useLiveData() {
  const [stock, setStock] = useState([]);
  const [movements, setMovements] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [stockData, movementData, warehouseData] = await Promise.all([
        apiRequest("/api/stock"),
        apiRequest("/api/movements?limit=1000"),
        apiRequest("/api/warehouses"),
      ]);
      setStock(Array.isArray(stockData) ? stockData : []);
      setWarehouses(Array.isArray(warehouseData) ? warehouseData : []);
      setMovements(Array.isArray(movementData) ? movementData : []);
      setError("");
      setUpdatedAt(new Date());
    } catch (err) {
      setError(err.message || "Tidak dapat menyambung ke API.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  return { stock, movements, warehouses, loading, error, updatedAt, reload };
}

export default function App() {
  const { notify, confirm } = useFeedback();
  const auth = useAuth();
  const [usersRefresh, setUsersRefresh] = useState(0);
  const [themePref, setThemePref] = useState(getThemePreference);
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || resolveTheme());
  const changeTheme = (pref) => {
    setThemePref(pref);
    setTheme(setThemePreference(pref));
  };
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(document.documentElement.dataset.theme));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);
  const [countsRefresh, setCountsRefresh] = useState(0);
  const { stock, movements, warehouses, loading, error, updatedAt, reload } = useLiveData();
  const items = useMemo(() => buildItems(stock), [stock]);
  const [route, setRoute] = useState(readHash);
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawer, setDrawer] = useState(null);
  const [stockFilter, setStockFilter] = useState(route.params.filter ?? "all");

  useEffect(() => {
    const onHash = () => {
      const next = readHash();
      setRoute(next);
      if (next.params.filter) setStockFilter(next.params.filter);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const visibleRoutes = routes.filter((r) => !r.adminOnly || auth.isAdmin);
  const current = visibleRoutes.find((r) => r.slug === route.slug) ?? visibleRoutes[0];
  const pendingCount = movements.filter((m) => m.movement_type === "OUTGOING" && m.status === "PENDING").length;
  const lowCount = items.filter(isLowStock).length;
  const badges = { outgoing: pendingCount, stock: lowCount };

  // Dispatches or cancels one or more pending lines of an order.
  async function finishLines(lines, doc, action) {
    const dispatching = action === "dispatch";
    const label = doc?.reference ?? lines[0].reference ?? lines[0].item_code;
    const summary = lines.map((m) => `${m.item_code} × ${m.quantity} ${m.unit ?? ""}`.trim()).join(", ");
    const ok = await confirm({
      title: `${dispatching ? "Dispatch" : "Cancel"} ${lines.length > 1 ? `${lines.length} lines of ` : ""}${label}?`,
      message: dispatching
        ? `${summary} to ${lines[0].party} will be deducted from stock.`
        : `${summary} reserved for ${lines[0].party} will be released back to available stock.`,
      confirmLabel: dispatching ? "Dispatch" : "Cancel order",
      tone: dispatching ? "primary" : "danger",
    });
    if (!ok) return;
    try {
      await apiRequest(`/api/movements/${action}`, { method: "POST", body: { ids: lines.map((m) => m.id) } });
      notify(
        dispatching
          ? `Dispatched ${lines.length} line${lines.length === 1 ? "" : "s"} of ${label} to ${lines[0].party}.`
          : `${lines.length} line${lines.length === 1 ? "" : "s"} of ${label} cancelled.`
      );
      reload();
    } catch (err) {
      notify(err.message, "error");
    }
  }

  const actions = {
    navigate(slug, params) {
      const query = params ? `?${new URLSearchParams(params)}` : "";
      if (slug === "stock") setStockFilter(params?.filter ?? "all");
      window.location.hash = `/${slug}${query}`;
      setMenuOpen(false);
    },
    // initial: { stockId, itemId, warehouse, lotNo }
    openMovement: (kind, initial = {}) =>
      setDrawer(kind === "outgoing" ? { type: "outgoing", initial } : { type: "movement", kind, initial }),
    openOutgoing: (initial = {}) => setDrawer({ type: "outgoing", initial }),
    printDocument(type, doc) {
      const query = doc.reference ? `ref=${encodeURIComponent(doc.reference)}` : `id=${doc.lines?.[0]?.id ?? doc.id}`;
      window.open(`${window.location.pathname}#/print?type=${type}&${query}`, "_blank");
    },
    openItemForm: (item) => setDrawer({ type: "itemForm", item }),
    openLotForm: (lot) => setDrawer({ type: "lotForm", lot }),
    openImport: () => setDrawer({ type: "import" }),
    openScanReceive: () => setDrawer({ type: "scanReceive" }),
    openStockDetail: (itemId) => setDrawer({ type: "stockDetail", itemId }),
    openUserForm: (user) => setDrawer({ type: "userForm", user }),
    openNewCount: () => setDrawer({ type: "newCount" }),
    reload,
    canDelete: auth.isAdmin,
    canEdit: auth.isAdmin,
    editMovement: (movement) => setDrawer({ type: "editMovement", movement }),
    async deleteMovement(m) {
      const label = { INCOMING: "incoming", OUTGOING: "outgoing", SCRAP: "scrap", DEFECT: "defect" }[m.movement_type] ?? "this";
      const effect =
        m.movement_type === "INCOMING"
          ? `${m.quantity} ${m.unit ?? ""} will be removed from stock again.`
          : m.movement_type === "OUTGOING" && m.status === "PENDING"
            ? `The ${m.quantity} ${m.unit ?? ""} reserved will be released.`
            : m.movement_type === "OUTGOING" && m.status === "COMPLETED"
              ? `${m.quantity} ${m.unit ?? ""} will be returned to stock.`
              : m.movement_type === "OUTGOING"
                ? "Stock is not affected."
                : `${m.quantity} ${m.unit ?? ""} will be returned to stock.`;
      const ok = await confirm({
        title: `Delete this ${label} record?`,
        message: `${m.item_code}${m.lot_no ? ` lot ${m.lot_no}` : ""} · ${effect} A note of the deletion is kept in Movement History.`,
        confirmLabel: "Delete record",
        tone: "danger",
      });
      if (!ok) return;
      try {
        await apiRequest(`/api/movements/${m.id}`, { method: "DELETE" });
        notify("Record deleted.");
        reload();
      } catch (err) {
        notify(err.message, "error");
      }
    },
    dispatchLines: (lines, doc) => finishLines(lines, doc, "dispatch"),
    cancelLines: (lines, doc) => finishLines(lines, doc, "cancel"),
    dispatch: (m) => finishLines([m], null, "dispatch"),
    cancel: (m) => finishLines([m], null, "cancel"),
    async deleteItem(item) {
      const ok = await confirm({
        title: `Delete ${item.item_code}?`,
        message: `${item.item_name} and all its lots (${item.quantity} ${item.unit} on hand) will be removed. Removed stock is logged in Movement History. This can't be undone.`,
        confirmLabel: "Delete item",
        tone: "danger",
      });
      if (!ok) return;
      try {
        await apiRequest(`/api/items/${item.id}`, { method: "DELETE" });
        notify(`${item.item_code} deleted.`);
        setDrawer(null);
        reload();
      } catch (err) {
        notify(err.message, "error");
      }
    },
    async deleteLot(lot) {
      const ok = await confirm({
        title: `Delete this lot of ${lot.item_code}?`,
        message: `${warehouseName(lot.warehouse, warehouses)} · ${lot.lot_no ? `Lot ${lot.lot_no}` : "No lot"} · ${lot.quantity} ${lot.unit} on hand. The removed quantity is logged in Movement History.`,
        confirmLabel: "Delete lot",
        tone: "danger",
      });
      if (!ok) return;
      try {
        await apiRequest(`/api/stock/${lot.id}`, { method: "DELETE" });
        notify(`Lot deleted.`);
        reload();
      } catch (err) {
        notify(err.message, "error");
      }
    },
  };

  const closeDrawer = useCallback(() => setDrawer(null), []);
  const detailItem = drawer?.type === "stockDetail" ? items.find((i) => i.id === drawer.itemId) : null;
  const shared = { stock, movements, warehouses, loading, actions };

  const pages = {
    dashboard: <DashboardPage {...shared} />,
    stock: <StockPage {...shared} filter={stockFilter} setFilter={setStockFilter} />,
    history: (
      <MovementListPage
        {...shared}
        key="history"
        types={["INCOMING", "OUTGOING", "TRANSFER", "SCRAP", "DEFECT", "ADJUSTMENT"]}
        segments={[
          { value: "all", label: "All", match: () => true },
          { value: "in", label: "In", match: (m) => Number(m.quantity_change) > 0 },
          { value: "out", label: "Out", match: (m) => Number(m.quantity_change) < 0 },
          { value: "other", label: "Other", match: (m) => !Number(m.quantity_change) },
        ]}
        columns={["date", "type", "item", "lot", "quantity", "change", "dept", "details", "reference", "by", "status"]}
        renderActions={(m) =>
          auth.isAdmin && EDITABLE_TYPES.includes(m.movement_type) && (
            <div className="row-actions">
              <button className="icon-btn" title="Edit" aria-label={`Edit record ${m.id}`} onClick={() => actions.editMovement(m)}>
                <Pencil size={15} />
              </button>
              <button className="icon-btn danger-icon" title="Delete" aria-label={`Delete record ${m.id}`} onClick={() => actions.deleteMovement(m)}>
                <Trash2 size={15} />
              </button>
            </div>
          )}
        emptyIcon={History}
        emptyTitle="No movements yet"
        emptyMessage="Receiving, dispatching and adjusting stock will build up the history here."
        exportName="movement-history"
      />
    ),
    incoming: (
      <MovementListPage
        {...shared}
        key="incoming"
        types={["INCOMING"]}
        toolbarActions={
          auth.isAdmin && (
            <button className="btn btn-secondary" onClick={() => actions.openScanReceive()}>
              <ScanLine size={15} /> Scan supplier DO
            </button>
          )
        }
        columns={["date", "item", "lot", "quantity", "dept", "supplier", "reference", "to", "by"]}
        renderActions={(m) => (
          <div className="row-actions">
            <button
              className="btn btn-sm btn-secondary"
              title="Print goods received note"
              onClick={() => actions.printDocument("grn", { reference: m.reference, lines: [m] })}
            >
              <Printer size={14} /> GRN
            </button>
            {auth.isAdmin && (
              <>
                <button className="icon-btn" title="Edit" aria-label={`Edit record ${m.id}`} onClick={() => actions.editMovement(m)}>
                  <Pencil size={15} />
                </button>
                <button className="icon-btn danger-icon" title="Delete" aria-label={`Delete record ${m.id}`} onClick={() => actions.deleteMovement(m)}>
                  <Trash2 size={15} />
                </button>
              </>
            )}
          </div>
        )}
        emptyIcon={PackagePlus}
        emptyTitle="No goods received yet"
        emptyMessage="Record deliveries from suppliers to add stock."
        emptyAction={auth.isAdmin && <button className="btn btn-primary" onClick={() => actions.openMovement("incoming")}><Plus size={16} /> Receive stock</button>}
        exportName="incoming"
      />
    ),
    outgoing: <OutgoingPage {...shared} />,
    transfers: (
      <MovementListPage
        {...shared}
        key="transfers"
        types={["TRANSFER"]}
        columns={["date", "item", "lot", "quantity", "deptMove", "reference", "by"]}
        emptyIcon={ArrowLeftRight}
        emptyTitle="No transfers yet"
        emptyMessage="Move items between locations and the record will appear here."
        emptyAction={auth.isAdmin && <button className="btn btn-primary" onClick={() => actions.openMovement("transfer")}><Plus size={16} /> New transfer</button>}
        exportName="transfers"
      />
    ),
    counts: (
      <CountsPage
        params={route.params}
        isAdmin={auth.isAdmin}
        warehouses={warehouses}
        actions={actions}
        refreshKey={countsRefresh}
      />
    ),
    users: auth.isAdmin && (
      <UsersPage currentUser={auth.user} openUserForm={actions.openUserForm} refreshKey={usersRefresh} />
    ),
    scrap: (
      <MovementListPage
        {...shared}
        key="scrap"
        types={["SCRAP", "DEFECT"]}
        segments={[
          { value: "ALL", label: "All", match: () => true },
          { value: "DEFECT", label: "Defect", match: (m) => m.movement_type === "DEFECT" },
          { value: "SCRAP", label: "Scrap", match: (m) => m.movement_type === "SCRAP" },
        ]}
        columns={["date", "type", "item", "lot", "quantity", "dept", "reason", "by"]}
        renderActions={(m) =>
          auth.isAdmin && EDITABLE_TYPES.includes(m.movement_type) && (
            <div className="row-actions">
              <button className="icon-btn" title="Edit" aria-label={`Edit record ${m.id}`} onClick={() => actions.editMovement(m)}>
                <Pencil size={15} />
              </button>
              <button className="icon-btn danger-icon" title="Delete" aria-label={`Delete record ${m.id}`} onClick={() => actions.deleteMovement(m)}>
                <Trash2 size={15} />
              </button>
            </div>
          )}
        emptyIcon={AlertTriangle}
        emptyTitle="No scrap or defects recorded"
        emptyMessage="Write off damaged or disposed stock here."
        emptyAction={auth.isAdmin && <button className="btn btn-primary" onClick={() => actions.openMovement("scrap")}><Plus size={16} /> Record scrap / defect</button>}
        exportName="scrap-defect"
      />
    ),
  };

  if (route.slug === "print") {
    return <PrintPage params={route.params} movements={movements} warehouses={warehouses} loading={loading} />;
  }

  return (
    <div className="shell">
      <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
        <div className="brand">
          <Logo size={38} />
          <div>
            <strong>Samwoo Colorant</strong>
            <span>Warehouse Management</span>
          </div>
        </div>

        <nav className="nav">
          {groups.filter((group) => visibleRoutes.some((r) => r.group === group)).map((group) => (
            <div key={group} className="nav-group">
              <span className="nav-group-label">{group}</span>
              {visibleRoutes
                .filter((r) => r.group === group)
                .map((r) => {
                  const Icon = r.icon;
                  const badge = badges[r.slug];
                  return (
                    <a
                      key={r.slug}
                      href={`#/${r.slug}`}
                      className={`nav-link ${route.slug === r.slug ? "active" : ""}`}
                      aria-current={route.slug === r.slug ? "page" : undefined}
                      onClick={() => {
                        setMenuOpen(false);
                        if (r.slug === "stock") setStockFilter("all");
                      }}
                    >
                      <Icon size={18} />
                      <span>{r.label}</span>
                      {badge > 0 && (
                        <span className={`nav-badge ${r.slug === "stock" ? "warn" : ""}`}>{badge}</span>
                      )}
                    </a>
                  );
                })}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <span className={`api-status ${error ? "down" : loading && !updatedAt ? "" : "up"}`}>
            {error ? <XCircle size={14} /> : <CheckCircle2 size={14} />}
            {error ? "API unavailable" : loading && !updatedAt ? "Connecting…" : "Connected"}
          </span>
        </div>
      </aside>
      {menuOpen && <div className="sidebar-backdrop" onClick={() => setMenuOpen(false)} />}

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setMenuOpen(true)} aria-label="Open menu">
            <Menu size={20} />
          </button>
          <div className="topbar-title">
            <h1>{current.label}</h1>
            <p>{current.subtitle}</p>
          </div>
          <div className="topbar-actions">
            <ThemeToggle theme={theme} onChange={changeTheme} />
            <button className="btn btn-secondary btn-refresh" onClick={reload} disabled={loading} title="Refresh data">
              <RefreshCw size={15} className={loading ? "spin" : ""} />
              <span className="hide-sm">
                {updatedAt
                  ? `Updated ${updatedAt.toLocaleTimeString("en-MY", { hour: "2-digit", minute: "2-digit" })}`
                  : "Refresh"}
              </span>
            </button>
            {current.primary && (!current.adminAction || auth.isAdmin) && (
              <button className="btn btn-primary" onClick={() => current.primary.run(actions)}>
                <Plus size={16} />
                <span className="hide-sm">{current.primary.label}</span>
              </button>
            )}
            <UserMenu
              user={auth.user}
              onChangePassword={() => setDrawer({ type: "password" })}
              onSignOut={auth.signOut}
              themePref={themePref}
              onTheme={changeTheme}
            />
          </div>
        </header>

        <main className="content">
          {error && (
            <div className="alert alert-error banner">
              <span>
                <strong>Could not load data.</strong> {error}
              </span>
              <button className="btn btn-sm btn-secondary" onClick={reload}>
                Try again
              </button>
            </div>
          )}
          {pages[current.slug]}
        </main>
      </div>

      {drawer?.type === "outgoing" && (
        <OutgoingDrawer
          key={JSON.stringify(drawer.initial)}
          stock={stock}
          warehouses={warehouses}
          initial={drawer.initial}
          onClose={closeDrawer}
          onSaved={reload}
        />
      )}
      {drawer?.type === "movement" && (
        <MovementDrawer
          key={`${drawer.kind}-${JSON.stringify(drawer.initial)}`}
          kind={drawer.kind}
          stock={stock}
          warehouses={warehouses}
          initial={drawer.initial}
          onClose={closeDrawer}
          onSaved={reload}
        />
      )}
      {drawer?.type === "userForm" && (
        <UserFormDrawer
          user={drawer.user}
          currentUserId={auth.user.id}
          onClose={closeDrawer}
          onSaved={() => setUsersRefresh((n) => n + 1)}
        />
      )}
      {drawer?.type === "password" && <ChangePasswordDrawer onClose={closeDrawer} />}
      {drawer?.type === "newCount" && (
        <NewCountDrawer
          stock={stock}
          warehouses={warehouses}
          onClose={closeDrawer}
          onCreated={(count) => {
            setDrawer(null);
            setCountsRefresh((n) => n + 1);
            actions.navigate("counts", { id: count.id });
          }}
        />
      )}
      {drawer?.type === "itemForm" && (
        <ItemFormDrawer item={drawer.item} stock={stock} warehouses={warehouses} onClose={closeDrawer} onSaved={reload} />
      )}
      {drawer?.type === "scanReceive" && (
        <ScanReceiveDrawer stock={stock} warehouses={warehouses} onClose={closeDrawer} onSaved={reload} />
      )}
      {drawer?.type === "import" && (
        <ImportDrawer warehouses={warehouses} stock={stock} onClose={closeDrawer} onImported={reload} />
      )}
      {drawer?.type === "editMovement" && (
        <EditMovementDrawer
          movement={drawer.movement}
          stock={stock}
          warehouses={warehouses}
          onClose={closeDrawer}
          onSaved={reload}
        />
      )}
      {drawer?.type === "lotForm" && (
        <LotFormDrawer lot={drawer.lot} stock={stock} warehouses={warehouses} onClose={closeDrawer} onSaved={reload} />
      )}
      {detailItem && (
        <StockDetailDrawer
          item={detailItem}
          movements={movements}
          warehouses={warehouses}
          actions={actions}
          canDelete={auth.isAdmin}
          onClose={closeDrawer}
        />
      )}
    </div>
  );
}
