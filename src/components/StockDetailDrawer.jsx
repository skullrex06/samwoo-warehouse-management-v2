import { AlertTriangle, ArrowLeftRight, PackagePlus, Pencil, Trash2, Truck } from "lucide-react";
import {
  availableQuantity,
  fefoSort,
  formatDateTime,
  formatNumber,
  isLowStock,
  warehouseName,
} from "../format.js";
import Drawer from "./Drawer.jsx";
import { ExpiryBadge } from "./lots.jsx";
import { StatusBadge, TypeBadge } from "./MovementTable.jsx";
import { RowMenu } from "./ui.jsx";

// Item-level view: totals, every lot with its own actions, and history.
export default function StockDetailDrawer({ item, movements, warehouses, actions, canDelete, onClose }) {
  const lotIds = new Set(item.lots.map((l) => l.id));
  const history = movements
    .filter((m) => lotIds.has(m.stock_id) || lotIds.has(m.to_stock_id) || m.item_code === item.item_code)
    .slice(0, 40);
  const available = availableQuantity(item);
  const low = isLowStock(item);
  const lots = [...item.lots].sort(fefoSort);

  return (
    <Drawer title={item.item_code} subtitle={item.item_name} onClose={onClose} width={620}>
      <div className="detail-badges">
        {Number(item.quantity) <= 0 ? (
          <span className="badge status-cancelled">Out of stock</span>
        ) : low ? (
          <span className="badge badge-warning">Low stock</span>
        ) : (
          <span className="badge status-completed">In stock</span>
        )}
        <span className="badge badge-neutral">
          {item.lots.length} lot{item.lots.length === 1 ? "" : "s"}
        </span>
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

      <div className="detail-section-head">
        <h4 className="form-section">Lots by department</h4>
        {actions.canEdit && (
          <button className="btn btn-sm btn-secondary" onClick={() => actions.openMovement("incoming", { itemId: item.id })}>
            <PackagePlus size={14} /> Receive
          </button>
        )}
      </div>
      {lots.length === 0 ? (
        <p className="muted small">No stock yet.{actions.canEdit ? " Use Receive to add the first lot." : ""}</p>
      ) : (
        <div className="lot-list">
          {lots.map((lot) => (
            <div key={lot.id} className="lot-row">
              <div className="lot-main">
                <strong>{warehouseName(lot.warehouse, warehouses)}</strong>
                <span>
                  {lot.lot_no ? `Lot ${lot.lot_no}` : "No lot"} · {lot.location ?? "No location"}
                </span>
                <ExpiryBadge date={lot.expiry_date} />
              </div>
              <div className="lot-qty">
                <strong>
                  {formatNumber(lot.quantity)} <span className="muted">{lot.unit}</span>
                </strong>
                {Number(lot.reserved_quantity) > 0 && (
                  <small>{formatNumber(lot.reserved_quantity)} reserved</small>
                )}
              </div>
              <div className="row-actions">
                {actions.canEdit && (
                  <button
                    className="btn btn-sm btn-secondary"
                    onClick={() => actions.openMovement("outgoing", { stockId: lot.id })}
                    disabled={availableQuantity(lot) <= 0}
                  >
                    <Truck size={14} /> Issue
                  </button>
                )}
                <RowMenu
                  label={`More actions for lot ${lot.lot_no || ""}`}
                  items={[
                    actions.canEdit && { label: "Receive into this lot", icon: PackagePlus, onSelect: () => actions.openMovement("incoming", { itemId: item.id, warehouse: lot.warehouse, lotNo: lot.lot_no }) },
                    actions.canEdit && { label: "Transfer", icon: ArrowLeftRight, onSelect: () => actions.openMovement("transfer", { stockId: lot.id }) },
                    actions.canEdit && { label: "Scrap / defect", icon: AlertTriangle, onSelect: () => actions.openMovement("scrap", { stockId: lot.id }) },
                    actions.canEdit && { label: "Edit lot", icon: Pencil, onSelect: () => actions.openLotForm(lot) },
                    canDelete && { label: "Delete lot", icon: Trash2, danger: true, onSelect: () => actions.deleteLot(lot) },
                  ].filter(Boolean)}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <h4 className="form-section">Recent movements</h4>
      {history.length === 0 ? (
        <p className="muted small">No movements recorded for this item yet.</p>
      ) : (
        <ul className="timeline">
          {history.map((m) => {
            const change = Number(m.quantity_change);
            const where =
              m.movement_type === "TRANSFER"
                ? `${warehouseName(m.warehouse, warehouses)}${m.from_location ? ` ${m.from_location}` : ""} → ${warehouseName(m.to_warehouse ?? m.warehouse, warehouses)}${m.to_location ? ` ${m.to_location}` : ""}`
                : warehouseName(m.warehouse, warehouses);
            return (
              <li key={m.id}>
                <div className="timeline-top">
                  <TypeBadge type={m.movement_type} />
                  {m.movement_type === "OUTGOING" || m.status !== "COMPLETED" ? <StatusBadge movement={m} /> : null}
                  <span className={`timeline-change ${change > 0 ? "text-success" : change < 0 ? "text-danger" : "muted"}`}>
                    {change ? `${change > 0 ? "+" : ""}${formatNumber(change)}` : `${formatNumber(m.quantity)} ${m.unit ?? ""}`}
                  </span>
                </div>
                <div className="timeline-meta">
                  {[
                    formatDateTime(m.created_at),
                    where,
                    m.lot_no ? `Lot ${m.lot_no}` : null,
                    m.party,
                    m.reference,
                    m.reason,
                    m.notes,
                    m.created_by ? `by ${m.created_by}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {actions.canEdit && (
      <div className="detail-footer">
        <button className="btn btn-secondary" onClick={() => actions.openItemForm(item)}>
          <Pencil size={15} /> Edit item
        </button>
        {canDelete && (
          <button className="btn btn-ghost-danger" onClick={() => actions.deleteItem(item)}>
            <Trash2 size={15} /> Delete item
          </button>
        )}
      </div>
      )}
    </Drawer>
  );
}
