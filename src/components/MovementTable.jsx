import {
  formatDateTime,
  formatNumber,
  movementTypeLabels,
  statusLabels,
} from "../format.js";

const allColumns = {
  date: { label: "Date", render: (m) => formatDateTime(m.created_at) },
  type: {
    label: "Type",
    render: (m) => (
      <span className={`type-pill type-${m.movement_type.toLowerCase()}`}>
        {movementTypeLabels[m.movement_type] ?? m.movement_type}
      </span>
    ),
  },
  item: {
    label: "Item",
    render: (m) => (
      <div className="cell-stack">
        <strong>{m.item_code}</strong>
        <small>{m.item_name}</small>
      </div>
    ),
  },
  quantity: {
    label: "Qty",
    numeric: true,
    render: (m) => `${formatNumber(m.quantity)} ${m.unit ?? ""}`,
  },
  change: {
    label: "Stock Change",
    numeric: true,
    render: (m) => {
      const change = Number(m.quantity_change);
      if (!change) return "—";
      return (
        <span className={change > 0 ? "change-up" : "change-down"}>
          {change > 0 ? "+" : ""}
          {formatNumber(change)}
        </span>
      );
    },
  },
  from: { label: "From", render: (m) => m.from_location ?? "—" },
  to: { label: "To", render: (m) => m.to_location ?? "—" },
  location: { label: "Location", render: (m) => m.to_location ?? m.from_location ?? "—" },
  party: { label: "Party", render: (m) => m.party ?? "—" },
  supplier: { label: "Supplier", render: (m) => m.party ?? "—" },
  customer: { label: "Customer / Destination", render: (m) => m.party ?? "—" },
  reference: { label: "Reference", render: (m) => m.reference ?? "—" },
  reason: { label: "Reason", render: (m) => m.reason ?? "—" },
  notes: { label: "Notes", render: (m) => m.notes ?? "—", wrap: true },
  details: {
    label: "Details",
    wrap: true,
    render: (m) =>
      [
        m.from_location || m.to_location
          ? `${m.from_location ?? "—"} → ${m.to_location ?? "—"}`
          : null,
        m.party,
        m.reason,
        m.notes,
      ]
        .filter(Boolean)
        .join(" · ") || "—",
  },
  status: {
    label: "Status",
    render: (m) => (
      <span className={`status-tag status-${m.status.toLowerCase()}`}>
        {m.movement_type === "OUTGOING" && m.status === "COMPLETED"
          ? "Dispatched"
          : statusLabels[m.status] ?? m.status}
      </span>
    ),
  },
};

export default function MovementTable({
  movements,
  columns,
  emptyMessage = "Tiada rekod.",
  renderActions,
}) {
  if (movements.length === 0) {
    return <p className="empty-state">{emptyMessage}</p>;
  }

  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            {columns.map((key) => (
              <th key={key} className={allColumns[key].numeric ? "numeric" : ""}>
                {allColumns[key].label}
              </th>
            ))}
            {renderActions && <th className="actions-col">Actions</th>}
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
                    className={[column.numeric && "numeric", column.wrap && "wrap"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {column.render(movement)}
                  </td>
                );
              })}
              {renderActions && (
                <td className="actions-col">{renderActions(movement)}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
