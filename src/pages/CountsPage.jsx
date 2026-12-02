import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCheck,
  ClipboardCheck,
  Equal,
  Printer,
  Send,
  XCircle,
} from "lucide-react";
import { apiRequest } from "../api.js";
import { formatDateTime, formatNumber, realLots, warehouseName } from "../format.js";
import { DepartmentSelect, ExpiryBadge } from "../components/lots.jsx";
import Drawer from "../components/Drawer.jsx";
import { useFeedback } from "../components/Feedback.jsx";
import { Card, EmptyState, SearchInput, Segmented, Spinner, Toolbar } from "../components/ui.jsx";

const statusBadge = {
  OPEN: ["status-pending", "In progress"],
  POSTED: ["status-completed", "Posted"],
  CANCELLED: ["status-cancelled", "Cancelled"],
};

function CountStatus({ status }) {
  const [cls, label] = statusBadge[status] ?? ["badge-neutral", status];
  return <span className={`badge ${cls}`}>{label}</span>;
}

function Progress({ done, total }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="progress" title={`${done} of ${total} counted`}>
      <div className="progress-bar">
        <span style={{ width: `${pct}%` }} />
      </div>
      <span className="nowrap">
        {done}/{total}
      </span>
    </div>
  );
}

export function NewCountDrawer({ stock, warehouses, onClose, onCreated }) {
  const { notify } = useFeedback();
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [department, setDepartment] = useState("");
  const lots = useMemo(
    () => realLots(stock).filter((lot) => !department || lot.warehouse === department),
    [stock, department]
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const prefixes = useMemo(() => {
    const set = new Set();
    for (const item of lots) {
      const match = String(item.location ?? "").match(/^[A-Za-z]+/);
      if (match) set.add(match[0].toUpperCase());
    }
    return [...set].sort();
  }, [lots]);

  const inScope = location.trim()
    ? lots.filter((item) =>
        String(item.location ?? "").toLowerCase().startsWith(location.trim().toLowerCase())
      ).length
    : lots.length;

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const count = await apiRequest("/api/counts", {
        method: "POST",
        body: { name, location_filter: location, warehouse: department || null },
      });
      notify(`Count sheet created with ${inScope} stock line${inScope === 1 ? "" : "s"}.`);
      onCreated(count);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Drawer
      title="New stock count"
      subtitle="Creates a count sheet. Stock is only changed when the count is posted."
      onClose={onClose}
      width={440}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="count-form" className="btn btn-primary" disabled={busy || !inScope}>
            {busy && <Spinner />}
            Create count sheet
          </button>
        </>
      }
    >
      <form id="count-form" className="form" onSubmit={submit}>
        <label className="field">
          <span className="field-label">
            Name <em>(optional)</em>
          </span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={`Stock count ${new Date().toISOString().slice(0, 10)}`}
          />
        </label>
        <label className="field">
          <span className="field-label">Department</span>
          <DepartmentSelect warehouses={warehouses} value={department} onChange={setDepartment} allowAll />
        </label>
        <label className="field">
          <span className="field-label">
            Location <em>(optional)</em>
          </span>
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Whole warehouse"
          />
          <span className="field-hint">Counts items whose location starts with this, e.g. "A" or "B-2".</span>
          {prefixes.length > 1 && (
            <div className="chip-row">
              <button type="button" className={`chip ${!location ? "active" : ""}`} onClick={() => setLocation("")}>
                All
              </button>
              {prefixes.map((prefix) => (
                <button
                  type="button"
                  key={prefix}
                  className={`chip ${location.toUpperCase() === prefix ? "active" : ""}`}
                  onClick={() => setLocation(prefix)}
                >
                  Zone {prefix}
                </button>
              ))}
            </div>
          )}
        </label>
        <div className={`alert ${inScope ? "alert-info" : "alert-error"}`}>
          {inScope
            ? `${inScope} stock line${inScope === 1 ? "" : "s"} (item × lot) will be on this count sheet.`
            : "No stock matches this department and location."}
        </div>
        {error && <div className="alert alert-error">{error}</div>}
      </form>
    </Drawer>
  );
}

function CountList({ counts, warehouses, loading, onOpen, onNew, canCreate }) {
  if (!counts.length) {
    return (
      <Card>
        <EmptyState
          icon={ClipboardCheck}
          title={loading ? "Loading counts…" : "No stock counts yet"}
          message={loading ? null : "Count what's physically on the shelves and correct any differences in one step."}
          action={
            !loading && canCreate && (
              <button className="btn btn-primary" onClick={onNew}>
                <ClipboardCheck size={16} /> Start a count
              </button>
            )
          }
        />
      </Card>
    );
  }

  return (
    <Card padded={false}>
      <div className="table-wrap">
        <table className="table table-responsive table-clickable">
          <thead>
            <tr>
              <th>Count</th>
              <th>Status</th>
              <th>Progress</th>
              <th>Started</th>
              <th>Closed</th>
            </tr>
          </thead>
          <tbody>
            {counts.map((count) => (
              <tr key={count.id} onClick={() => onOpen(count.id)}>
                <td data-label="Item">
                  <div className="cell-item">
                    <strong>{count.name}</strong>
                    <span>
                      COUNT-{count.id} · {count.warehouse ? warehouseName(count.warehouse, warehouses) : "All departments"}
                      {count.location_filter ? ` · Location ${count.location_filter}*` : ""}
                    </span>
                  </div>
                </td>
                <td data-label="Status">
                  <CountStatus status={count.status} />
                </td>
                <td data-label="Progress">
                  <Progress done={Number(count.counted_lines)} total={Number(count.total_lines)} />
                </td>
                <td data-label="Started" className="muted">
                  {formatDateTime(count.created_at)}
                  {count.created_by && <div className="small">by {count.created_by}</div>}
                </td>
                <td data-label="Closed" className="muted">
                  {count.closed_at ? formatDateTime(count.closed_at) : "—"}
                  {count.closed_by && <div className="small">by {count.closed_by}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function CountSheet({ id, isAdmin, warehouses, onBack, onChanged }) {
  const { notify, confirm } = useFeedback();
  const [count, setCount] = useState(null);
  const [error, setError] = useState("");
  const [values, setValues] = useState({}); // stock_id -> string as typed
  const [dirty, setDirty] = useState({}); // stock_id -> true when unsaved
  const [saveState, setSaveState] = useState("saved"); // saved | pending | saving | error
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const timer = useRef(null);
  const inputs = useRef({});
  const latest = useRef({});
  latest.current = values;

  const load = useCallback(async () => {
    try {
      const data = await apiRequest(`/api/counts/${id}`);
      setCount(data);
      setValues(
        Object.fromEntries(
          data.lines.map((l) => [l.stock_id, l.counted_quantity == null ? "" : String(l.counted_quantity)])
        )
      );
      setDirty({});
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const open = count?.status === "OPEN";

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    const ids = Object.keys(dirty);
    if (!ids.length) return true;
    const sent = Object.fromEntries(ids.map((stockId) => [stockId, values[stockId]]));
    setSaveState("saving");
    try {
      await apiRequest(`/api/counts/${id}/lines`, {
        method: "PUT",
        body: {
          lines: ids.map((stockId) => ({
            stock_id: Number(stockId),
            counted_quantity: sent[stockId] === "" ? null : Number(sent[stockId]),
          })),
        },
      });
      // Only clear rows whose value hasn't changed again while saving.
      setDirty((current) => {
        const next = { ...current };
        for (const stockId of ids) if (latest.current[stockId] === sent[stockId]) delete next[stockId];
        return next;
      });
      setSaveState("saved");
      return true;
    } catch (err) {
      setSaveState("error");
      notify(err.message, "error");
      return false;
    }
  }, [dirty, values, id, notify]);

  // Autosave shortly after typing stops.
  useEffect(() => {
    if (!Object.keys(dirty).length) return;
    setSaveState("pending");
    clearTimeout(timer.current);
    timer.current = setTimeout(save, 1200);
    return () => clearTimeout(timer.current);
  }, [dirty, values, save]);

  useEffect(() => {
    const warn = (event) => {
      if (Object.keys(dirty).length) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function setValue(stockId, value) {
    if (value !== "" && (!Number.isFinite(Number(value)) || Number(value) < 0)) return;
    setValues((current) => ({ ...current, [stockId]: value }));
    setDirty((current) => ({ ...current, [stockId]: true }));
  }

  const rows = useMemo(() => {
    if (!count) return [];
    return count.lines.map((line) => {
      const system = Number(open ? line.quantity : line.posted_system_quantity ?? line.quantity);
      const raw = values[line.stock_id] ?? "";
      const counted = raw === "" ? null : Number(raw);
      return { ...line, system, counted, variance: counted == null ? null : counted - system };
    });
  }, [count, values, open]);

  const stats = useMemo(() => {
    const counted = rows.filter((r) => r.counted != null);
    const variances = counted.filter((r) => r.variance !== 0);
    return {
      total: rows.length,
      counted: counted.length,
      variances: variances.length,
      net: variances.reduce((sum, r) => sum + r.variance, 0),
      belowReserved: counted.filter((r) => r.counted < Number(r.reserved_quantity || 0)),
    };
  }, [rows]);

  const visible = rows.filter((row) => {
    const term = search.trim().toLowerCase();
    if (term && ![row.item_code, row.item_name, row.location, row.lot_no].some((v) => v && String(v).toLowerCase().includes(term))) {
      return false;
    }
    if (filter === "todo") return row.counted == null;
    if (filter === "done") return row.counted != null;
    if (filter === "variance") return row.counted != null && row.variance !== 0;
    return true;
  });

  function focusNext(stockId) {
    const index = visible.findIndex((r) => r.stock_id === stockId);
    const next = visible[index + 1];
    if (next) inputs.current[next.stock_id]?.focus();
  }

  async function post() {
    if (!(await save())) return;
    if (stats.belowReserved.length) {
      notify(
        `Counted below reserved quantity: ${stats.belowReserved.map((r) => r.item_code).join(", ")}. Dispatch or cancel those orders first.`,
        "error"
      );
      return;
    }
    const ok = await confirm({
      title: "Post this count?",
      message:
        `${stats.variances} item${stats.variances === 1 ? "" : "s"} will be adjusted ` +
        `(net ${stats.net > 0 ? "+" : ""}${formatNumber(stats.net)}). ` +
        `${stats.total - stats.counted} uncounted item${stats.total - stats.counted === 1 ? "" : "s"} stay unchanged. ` +
        "The count is then closed and can't be edited.",
      confirmLabel: "Post count",
    });
    if (!ok) return;
    setBusy(true);
    try {
      const result = await apiRequest(`/api/counts/${id}/post`, { method: "POST" });
      notify(`Count posted. ${result.adjusted} item${result.adjusted === 1 ? "" : "s"} adjusted.`);
      await load();
      onChanged();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    const ok = await confirm({
      title: "Cancel this count?",
      message: "The count sheet is closed without changing any stock.",
      confirmLabel: "Cancel count",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await apiRequest(`/api/counts/${id}/cancel`, { method: "POST" });
      notify("Count cancelled.");
      await load();
      onChanged();
    } catch (err) {
      notify(err.message, "error");
    }
  }

  if (error) {
    return (
      <div className="page">
        <button className="btn btn-link back-link" onClick={onBack}>
          <ArrowLeft size={14} /> All counts
        </button>
        <div className="alert alert-error">{error}</div>
      </div>
    );
  }
  if (!count) {
    return <EmptyState title="Loading count sheet…" />;
  }

  const unsaved = Object.keys(dirty).length;

  return (
    <div className="page count-sheet">
      <button className="btn btn-link back-link no-print" onClick={onBack}>
        <ArrowLeft size={14} /> All counts
      </button>

      <Card>
        <div className="count-header">
          <div>
            <div className="count-title">
              <h2>{count.name}</h2>
              <CountStatus status={count.status} />
            </div>
            <p className="muted small">
              COUNT-{count.id} · {count.warehouse ? warehouseName(count.warehouse, warehouses) : "All departments"}
              {count.location_filter ? ` · Location ${count.location_filter}*` : ""} ·
              Started {formatDateTime(count.created_at)}
              {count.created_by ? ` by ${count.created_by}` : ""}
              {count.closed_at &&
                ` · ${count.status === "POSTED" ? "Posted" : "Cancelled"} ${formatDateTime(count.closed_at)}${
                  count.closed_by ? ` by ${count.closed_by}` : ""
                }`}
            </p>
          </div>
          <div className="count-actions no-print">
            <button className="btn btn-secondary" onClick={() => window.print()}>
              <Printer size={15} /> Print sheet
            </button>
            {open && isAdmin && (
              <button className="btn btn-secondary" onClick={cancel}>
                <XCircle size={15} /> Cancel count
              </button>
            )}
            {open && isAdmin && (
              <button className="btn btn-primary" onClick={post} disabled={busy || !stats.counted}>
                {busy ? <Spinner /> : <Send size={15} />} Post count
              </button>
            )}
          </div>
        </div>

        <div className="count-stats">
          <div>
            <span>Counted</span>
            <strong>
              {stats.counted} <small>/ {stats.total}</small>
            </strong>
            <Progress done={stats.counted} total={stats.total} />
          </div>
          <div>
            <span>Items with difference</span>
            <strong className={stats.variances ? "text-warning" : ""}>{stats.variances}</strong>
          </div>
          <div>
            <span>Net difference</span>
            <strong className={stats.net > 0 ? "text-success" : stats.net < 0 ? "text-danger" : ""}>
              {stats.net > 0 ? "+" : ""}
              {formatNumber(stats.net)}
            </strong>
          </div>
          {open && isAdmin && (
            <div className="no-print">
              <span>Saving</span>
              <strong className={`save-state save-${saveState}`}>
                {saveState === "saving"
                  ? "Saving…"
                  : saveState === "pending"
                    ? `${unsaved} unsaved`
                    : saveState === "error"
                      ? "Not saved"
                      : "All saved"}
              </strong>
              {saveState === "error" && (
                <button className="btn btn-link" onClick={save}>
                  Retry
                </button>
              )}
            </div>
          )}
        </div>
        {open && !isAdmin && (
          <p className="muted small no-print count-note">
            View only. Only admins can enter counted quantities and post the count.
          </p>
        )}
      </Card>

      <Card padded={false}>
        <div className="card-toolbar no-print">
          <Toolbar>
            <SearchInput value={search} onChange={setSearch} placeholder="Search code, name or location…" />
            <Segmented
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "All", count: stats.total },
                { value: "todo", label: "Not counted", count: stats.total - stats.counted },
                { value: "done", label: "Counted", count: stats.counted },
                { value: "variance", label: "Differences", count: stats.variances },
              ]}
            />
          </Toolbar>
        </div>
        <div className="table-wrap">
          <table className="table table-responsive count-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Department</th>
                <th>Lot / Expiry</th>
                <th>Location</th>
                <th className="num">System</th>
                <th className="num">Counted</th>
                <th className="num">Difference</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.stock_id} className={row.variance ? "row-variance" : ""}>
                  <td data-label="Item">
                    <div className="cell-item">
                      <strong>{row.item_code}</strong>
                      <span>{row.item_name ?? "Item deleted"}</span>
                    </div>
                  </td>
                  <td data-label="Department">{warehouseName(row.warehouse, warehouses)}</td>
                  <td data-label="Lot / Expiry">
                    <div className="cell-item">
                      <strong>{row.lot_no || "—"}</strong>
                      {row.expiry_date && <ExpiryBadge date={row.expiry_date} compact />}
                    </div>
                  </td>
                  <td data-label="Location">{row.location ?? <span className="muted">—</span>}</td>
                  <td data-label="System" className="num">
                    {formatNumber(row.system)} <span className="muted">{row.unit}</span>
                  </td>
                  <td data-label="Counted" className="num">
                    {open && isAdmin ? (
                      <div className="count-input">
                        <input
                          ref={(el) => (inputs.current[row.stock_id] = el)}
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          value={values[row.stock_id] ?? ""}
                          placeholder="—"
                          aria-label={`Counted quantity for ${row.item_code}${row.lot_no ? ` lot ${row.lot_no}` : ""}`}
                          onChange={(e) => setValue(row.stock_id, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              focusNext(row.stock_id);
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="icon-btn no-print"
                          title="Matches system quantity"
                          aria-label={`Set ${row.item_code} counted to system quantity`}
                          onClick={() => {
                            setValue(row.stock_id, String(row.system));
                            focusNext(row.stock_id);
                          }}
                        >
                          <Equal size={14} />
                        </button>
                        <span className="print-only print-blank" />
                      </div>
                    ) : row.counted == null ? (
                      <span className="muted">Not counted</span>
                    ) : (
                      formatNumber(row.counted)
                    )}
                  </td>
                  <td data-label="Difference" className="num">
                    {row.variance == null ? (
                      <span className="muted">—</span>
                    ) : row.variance === 0 ? (
                      <span className="text-success">
                        <CheckCheck size={14} /> Match
                      </span>
                    ) : (
                      <span className={row.variance > 0 ? "text-success" : "text-danger"}>
                        {row.variance > 0 ? "+" : ""}
                        {formatNumber(row.variance)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {visible.length === 0 && <EmptyState title="No items match" message="Try a different search or filter." />}
        </div>
        {open && isAdmin && (
          <div className="card-foot no-print">
            Tip: type a quantity and press Enter to move to the next item. Use = when the shelf matches the system.
          </div>
        )}
      </Card>
    </div>
  );
}

export default function CountsPage({ params, isAdmin, warehouses, actions, refreshKey }) {
  const [counts, setCounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setCounts(await apiRequest("/api/counts"));
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const id = Number(params?.id);
  if (id) {
    return (
      <CountSheet
        key={id}
        id={id}
        isAdmin={isAdmin}
        warehouses={warehouses}
        onBack={() => actions.navigate("counts")}
        onChanged={() => {
          load();
          actions.reload();
        }}
      />
    );
  }

  return (
    <div className="page">
      {error && <div className="alert alert-error">{error}</div>}
      <CountList
        counts={counts}
        warehouses={warehouses}
        loading={loading}
        onOpen={(countId) => actions.navigate("counts", { id: countId })}
        onNew={() => actions.openNewCount()}
        canCreate={isAdmin}
      />
    </div>
  );
}
