import { ArrowLeftRight, AlertTriangle, PackagePlus, Pencil, Trash2, Truck } from "lucide-react";
import { availableQuantity, formatDateTime, formatNumber, isLowStock } from "../format.js";
import Drawer from "./Drawer.jsx";
import { StatusBadge, TypeBadge } from "./MovementTable.jsx";

export default function StockDetailDrawer({ item, movements, onClose, onAction, onEdit, onDelete }) {
  const history = movements.filter((m) => m.stock_id === item.id).slice(0, 30);
  const available = availableQuantity(item);
  const low = isLowStock(item);

  return (
    <Drawer title={item.item_code} subtitle={item.item_name} onClose={onClose} width={520}>
      <div className="detail-badges">
        {Number(item.quantity) === 0 ? (
          <span className="badge status-cancelled">Out of stock</span>
        ) : low ? (
          <span className="badge badge-warning">Low stock</span>
        ) : (
          <span className="badge status-completed">In stock</span>
        )}
        {item.location && <span className="badge badge-neutral">Location {item.location}</span>}
      </div>

      <div className="detail-metrics">
        <div>
          <span>On hand</span>
          <strong>{formatNumber(item.quantity)}</strong>
          <small>{item.unit}</small>
        </div>
        <div>
          <span>Reserved</span>
          <strong>{formatNumber(item.reserved_quantity)}</strong>
          <small>{item.unit}</small>
        </div>
        <div>
          <span>Available</span>
          <strong className={available <= 0 ? "text-danger" : ""}>{formatNumber(available)}</strong>
          <small>{item.unit}</small>
        </div>
        <div>
          <span>Min stock</span>
          <strong className={low ? "text-warning" : ""}>{formatNumber(item.min_stock)}</strong>
          <small>{item.unit}</small>
        </div>
      </div>

      {item.description && <p className="detail-description">{item.description}</p>}

      <div className="quick-actions compact">
        <button className="quick-action" onClick={() => onAction("incoming", item.id)}>
          <PackagePlus size={18} /> Receive
        </button>
        <button className="quick-action" onClick={() => onAction("outgoing", item.id)}>
          <Truck size={18} /> Outgoing
        </button>
        <button className="quick-action" onClick={() => onAction("transfer", item.id)}>
          <ArrowLeftRight size={18} /> Transfer
        </button>
        <button className="quick-action" onClick={() => onAction("scrap", item.id)}>
          <AlertTriangle size={18} /> Scrap / defect
        </button>
      </div>

      <h4 className="form-section">Recent movements</h4>
      {history.length === 0 ? (
        <p className="muted small">No movements recorded for this item yet.</p>
      ) : (
        <ul className="timeline">
          {history.map((m) => {
            const change = Number(m.quantity_change);
            return (
              <li key={m.id}>
                <div className="timeline-top">
                  <TypeBadge type={m.movement_type} />
                  {m.status !== "COMPLETED" || m.movement_type === "OUTGOING" ? (
                    <StatusBadge movement={m} />
                  ) : null}
                  <span className={`timeline-change ${change > 0 ? "text-success" : change < 0 ? "text-danger" : "muted"}`}>
                    {change ? `${change > 0 ? "+" : ""}${formatNumber(change)}` : `${formatNumber(m.quantity)} ${m.unit ?? ""}`}
                  </span>
                </div>
                <div className="timeline-meta">
                  {formatDateTime(m.created_at)}
                  {[
                    m.movement_type === "TRANSFER" ? `${m.from_location ?? "—"} → ${m.to_location}` : null,
                    m.party,
                    m.reference,
                    m.reason,
                    m.notes,
                    m.created_by ? `by ${m.created_by}` : null,
                  ]
                    .filter(Boolean)
                    .map((part) => ` · ${part}`)
                    .join("")}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="detail-footer">
        <button className="btn btn-secondary" onClick={() => onEdit(item)}>
          <Pencil size={15} /> Edit item
        </button>
        {onDelete && (
          <button className="btn btn-ghost-danger" onClick={() => onDelete(item)}>
            <Trash2 size={15} /> Delete
          </button>
        )}
      </div>
    </Drawer>
  );
}
