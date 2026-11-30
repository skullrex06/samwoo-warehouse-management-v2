import { formatDate, formatDateTime, formatNumber, movementTypeLabels, statusLabels, warehouseName } from "../format.js";

export function TypeBadge({ type }) {
  return (
    <span className={`badge type-${type.toLowerCase()}`}>
      {movementTypeLabels[type] ?? type}
    </span>
  );
}

export function StatusBadge({ movement }) {
  const label =
    movement.movement_type === "OUTGOING" && movement.status === "COMPLETED"
      ? "Dispatched"
      : statusLabels[movement.status] ?? movement.status;
  return <span className={`badge status-${movement.status.toLowerCase()}`}>{label}</span>;
}

const columnsFor = (warehouses) => ({
  lot: {
    label: "Lot / Expiry",
    render: (m) =>
      m.lot_no || m.expiry_date ? (
        <div className="cell-item">
          <strong>{m.lot_no ?? "—"}</strong>
          <span>{m.expiry_date ? `Exp ${formatDate(m.expiry_date)}` : "No expiry"}</span>
        </div>
      ) : (
        <span className="muted">—</span>
      ),
  },
  dept: { label: "Department", render: (m) => warehouseName(m.warehouse, warehouses) },
  deptMove: {
    label: "From → To",
    wrap: true,
    render: (m) => (
      <span>
        {warehouseName(m.warehouse, warehouses)}
        {m.from_location ? ` · ${m.from_location}` : ""}
        <span className="muted"> → </span>
        {warehouseName(m.to_warehouse ?? m.warehouse, warehouses)}
        {m.to_location ? ` · ${m.to_location}` : ""}
      </span>
    ),
  },
  date: { label: "Date", render: (m) => <span className="muted nowrap">{formatDateTime(m.created_at)}</span> },
  type: { label: "Type", render: (m) => <TypeBadge type={m.movement_type} /> },
  item: {
    label: "Item",
    render: (m) => (
      <div className="cell-item">
        <strong>{m.item_code}</strong>
        <span>{m.item_name}</span>
      </div>
    ),
  },
  quantity: {
    label: "Qty",
    numeric: true,
    render: (m) => (
      <span className="nowrap">
        <strong>{formatNumber(m.quantity)}</strong> <span className="muted">{m.unit}</span>
      </span>
    ),
  },
  change: {
    label: "Change",
    numeric: true,
    render: (m) => {
      const change = Number(m.quantity_change);
      if (!change) return <span className="muted">—</span>;
      return (
        <span className={change > 0 ? "text-success" : "text-danger"}>
          {change > 0 ? "+" : ""}
          {formatNumber(change)}
        </span>
      );
    },
  },
  from: { label: "From", render: (m) => m.from_location ?? <span className="muted">—</span> },
  to: { label: "To", render: (m) => m.to_location ?? <span className="muted">—</span> },
  supplier: { label: "Supplier", render: (m) => m.party ?? <span className="muted">—</span> },
  customer: { label: "Customer", render: (m) => m.party ?? <span className="muted">—</span> },
  reference: { label: "Reference", render: (m) => m.reference ?? <span className="muted">—</span> },
  reason: { label: "Reason", wrap: true, render: (m) => m.reason ?? <span className="muted">—</span> },
  notes: { label: "Notes", wrap: true, render: (m) => m.notes ?? <span className="muted">—</span> },
  details: {
    label: "Details",
    wrap: true,
    render: (m) => {
      const parts = [
        m.movement_type === "TRANSFER"
          ? `${warehouseName(m.warehouse, warehouses)} ${m.from_location ?? ""} → ${warehouseName(m.to_warehouse ?? m.warehouse, warehouses)} ${m.to_location ?? ""}`.replace(/\s+/g, " ")
          : null,
        m.party,
        m.reason,
        m.notes,
      ].filter(Boolean);
      return parts.length ? parts.join(" · ") : <span className="muted">—</span>;
    },
  },
  by: {
    label: "By",
    render: (m) => {
      if (!m.created_by) return <span className="muted">—</span>;
      if (m.completed_by && m.completed_by !== m.created_by) {
        return (
          <span className="cell-by">
            {m.created_by}
            <small>{m.status === "CANCELLED" ? "Cancelled" : "Dispatched"} by {m.completed_by}</small>
          </span>
        );
      }
      return m.created_by;
    },
  },
  status: { label: "Status", render: (m) => <StatusBadge movement={m} /> },
});

// Data table for movement records. Collapses into cards on small screens.
export default function MovementTable({ movements, columns, renderActions, empty, warehouses = [] }) {
  if (movements.length === 0) return empty ?? null;
  const allColumns = columnsFor(warehouses);

  return (
    <div className="table-wrap">
      <table className="table table-responsive">
        <thead>
          <tr>
            {columns.map((key) => (
              <th key={key} className={allColumns[key].numeric ? "num" : ""}>
                {allColumns[key].label}
              </th>
            ))}
            {renderActions && <th className="actions"><span className="sr-only">Actions</span></th>}
          </tr>
        </thead>
        <tbody>
          {movements.map((movement) => (
            <tr key={movement.id}>
              {columns.map((key) => {
                const column = allColumns[key];
                return (
                  <td
                    key={key}
                    data-label={column.label}
                    className={[column.numeric && "num", column.wrap && "wrap"].filter(Boolean).join(" ")}
                  >
                    {column.render(movement)}
                  </td>
                );
              })}
              {renderActions && <td className="actions">{renderActions(movement)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
