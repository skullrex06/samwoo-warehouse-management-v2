import { Fragment, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Download, Pencil, Plus, Printer, Trash2, Truck } from "lucide-react";
import { formatDate, formatDateTime, formatNumber, groupDocuments, matchesSearch, warehouseName } from "../format.js";
import { downloadCsv } from "../csv.js";
import { Card, EmptyState, SearchInput, Segmented, Toolbar } from "../components/ui.jsx";
import { DepartmentSelect } from "../components/lots.jsx";

const statusInfo = {
  PENDING: ["status-pending", "Pending"],
  PARTIAL: ["status-pending", "Partly dispatched"],
  COMPLETED: ["status-completed", "Dispatched"],
  CANCELLED: ["status-cancelled", "Cancelled"],
};

function DocStatus({ status }) {
  const [cls, label] = statusInfo[status] ?? ["badge-neutral", status];
  return <span className={`badge ${cls}`}>{label}</span>;
}

const csvColumns = (warehouses) => [
  ["DO No", (m) => m.reference],
  ["Date", (m) => formatDateTime(m.created_at)],
  ["Customer", (m) => m.party],
  ["Item Code", (m) => m.item_code],
  ["Item Name", (m) => m.item_name],
  ["Department", (m) => warehouseName(m.warehouse, warehouses)],
  ["Lot No", (m) => m.lot_no],
  ["Expiry Date", (m) => m.expiry_date],
  ["Quantity", (m) => m.quantity],
  ["Unit", (m) => m.unit],
  ["Status", (m) => (m.status === "COMPLETED" ? "Dispatched" : m.status)],
  ["Created By", (m) => m.created_by],
  ["Dispatched/Cancelled By", (m) => m.completed_by],
];

// Outgoing orders grouped into delivery orders (one row per DO number).
export default function OutgoingPage({ movements, warehouses, loading, actions }) {
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("");
  const [segment, setSegment] = useState("open");
  const [expanded, setExpanded] = useState(() => new Set());

  const docs = useMemo(() => {
    const lines = movements.filter(
      (m) => m.movement_type === "OUTGOING" && (!department || m.warehouse === department)
    );
    return groupDocuments(lines);
  }, [movements, department]);

  const segments = {
    open: (d) => d.status === "PENDING" || d.status === "PARTIAL",
    done: (d) => d.status === "COMPLETED",
    cancelled: (d) => d.status === "CANCELLED",
    all: () => true,
  };
  const visible = docs.filter(
    (d) => segments[segment](d) && (!search.trim() || d.lines.some((m) => matchesSearch(m, search)))
  );

  function toggle(key) {
    setExpanded((current) => {
      const next = new Set(current);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  return (
    <div className="page">
      <Card padded={false}>
        <div className="card-toolbar">
          <Toolbar>
            <SearchInput value={search} onChange={setSearch} placeholder="Search DO no., customer, item, lot…" />
            <DepartmentSelect className="filter-select" warehouses={warehouses} value={department} onChange={setDepartment} allowAll />
            <div className="toolbar-end">
              <button
                className="btn btn-secondary"
                onClick={() => downloadCsv("outgoing", csvColumns(warehouses), visible.flatMap((d) => d.lines))}
                disabled={visible.length === 0}
              >
                <Download size={15} /> Export CSV
              </button>
            </div>
          </Toolbar>
          <div className="toolbar-row">
            <Segmented
              value={segment}
              onChange={setSegment}
              options={[
                { value: "open", label: "To dispatch", count: docs.filter(segments.open).length },
                { value: "done", label: "Dispatched", count: docs.filter(segments.done).length },
                { value: "cancelled", label: "Cancelled", count: docs.filter(segments.cancelled).length },
                { value: "all", label: "All", count: docs.length },
              ]}
            />
          </div>
        </div>

        {visible.length === 0 ? (
          docs.length === 0 && !loading ? (
            <EmptyState
              icon={Truck}
              title="No outgoing orders"
              message="Create an order to reserve stock, then dispatch it when it ships."
              action={
                actions.canEdit && <button className="btn btn-primary" onClick={() => actions.openOutgoing()}>
                  <Plus size={16} /> New outgoing
                </button>
              }
            />
          ) : (
            <EmptyState icon={Truck} title={loading ? "Loading…" : "No matching orders"} message={loading ? null : "Try a different search or filter."} />
          )
        ) : (
          <div className="table-wrap">
            <table className="table table-responsive doc-table">
              <thead>
                <tr>
                  <th aria-label="Expand" />
                  <th>DO No.</th>
                  <th>Date</th>
                  <th>Customer</th>
                  <th>Items</th>
                  <th>Status</th>
                  <th className="actions">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((doc) => {
                  const open = expanded.has(doc.key);
                  return (
                    <Fragment key={doc.key}>
                      <tr className="doc-row" onClick={() => toggle(doc.key)}>
                        <td className="expand-cell">{open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</td>
                        <td data-label="Item">
                          <div className="cell-item">
                            <strong>{doc.reference ?? "—"}</strong>
                            <span>
                              {doc.lines.length} line{doc.lines.length === 1 ? "" : "s"}
                              {doc.created_by ? ` · by ${doc.created_by}` : ""}
                            </span>
                          </div>
                        </td>
                        <td data-label="Date" className="muted nowrap">{formatDateTime(doc.created_at)}</td>
                        <td data-label="Customer">{doc.party ?? "—"}</td>
                        <td data-label="Items" className="wrap">
                          {doc.lines
                            .slice(0, 3)
                            .map((m) => `${m.item_code} × ${formatNumber(m.quantity)}`)
                            .join(", ")}
                          {doc.lines.length > 3 ? ` +${doc.lines.length - 3} more` : ""}
                        </td>
                        <td data-label="Status">
                          <DocStatus status={doc.status} />
                        </td>
                        <td className="actions" onClick={(e) => e.stopPropagation()}>
                          <div className="row-actions">
                            <button className="btn btn-sm btn-secondary" onClick={() => actions.printDocument("do", doc)} title="Print delivery order">
                              <Printer size={14} /> DO
                            </button>
                            {actions.canEdit && doc.pending.length > 0 && (
                              <>
                                <button className="btn btn-sm btn-success" onClick={() => actions.dispatchLines(doc.pending, doc)}>
                                  Dispatch{doc.pending.length < doc.lines.length || doc.lines.length > 1 ? ` (${doc.pending.length})` : ""}
                                </button>
                                <button className="btn btn-sm btn-secondary" onClick={() => actions.cancelLines(doc.pending, doc)}>
                                  Cancel
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                      {open && (
                        <tr className="doc-lines-row">
                          <td colSpan={7}>
                            <table className="table doc-lines">
                              <thead>
                                <tr>
                                  <th>Item</th>
                                  <th>Department</th>
                                  <th>Lot / Expiry</th>
                                  <th className="num">Qty</th>
                                  <th>Status</th>
                                  <th className="actions">
                                    <span className="sr-only">Actions</span>
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {doc.lines.map((m) => (
                                  <tr key={m.id}>
                                    <td>
                                      <div className="cell-item">
                                        <strong>{m.item_code}</strong>
                                        <span>{m.item_name}</span>
                                      </div>
                                    </td>
                                    <td>{warehouseName(m.warehouse, warehouses)}</td>
                                    <td>
                                      <div className="cell-item">
                                        <strong>{m.lot_no ?? "—"}</strong>
                                        <span>{m.expiry_date ? `Exp ${formatDate(m.expiry_date)}` : "No expiry"}</span>
                                      </div>
                                    </td>
                                    <td className="num nowrap">
                                      <strong>{formatNumber(m.quantity)}</strong> <span className="muted">{m.unit}</span>
                                    </td>
                                    <td>
                                      <DocStatus status={m.status} />
                                      {m.completed_by && <div className="muted small">by {m.completed_by}</div>}
                                    </td>
                                    <td className="actions">
                                      {actions.canEdit && (
                                        <div className="row-actions">
                                          {m.status === "PENDING" && doc.lines.length > 1 && (
                                            <>
                                              <button className="btn btn-sm btn-secondary" onClick={() => actions.dispatchLines([m], doc)}>
                                                Dispatch line
                                              </button>
                                              <button className="btn btn-sm btn-secondary" onClick={() => actions.cancelLines([m], doc)}>
                                                Cancel line
                                              </button>
                                            </>
                                          )}
                                          <button className="icon-btn" title="Edit" aria-label={`Edit line ${m.id}`} onClick={() => actions.editMovement(m)}>
                                            <Pencil size={15} />
                                          </button>
                                          <button className="icon-btn danger-icon" title="Delete" aria-label={`Delete line ${m.id}`} onClick={() => actions.deleteMovement(m)}>
                                            <Trash2 size={15} />
                                          </button>
                                        </div>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                            {doc.lines[0].notes && <p className="muted small doc-notes">Notes: {doc.lines[0].notes}</p>}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {visible.length > 0 && (
          <div className="card-foot">
            Showing {visible.length} order{visible.length === 1 ? "" : "s"} · Click an order to see its lines
          </div>
        )}
      </Card>
    </div>
  );
}
