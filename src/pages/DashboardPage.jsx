import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Boxes,
  CalendarClock,
  CheckCircle2,
  Clock,
  PackagePlus,
  PackageSearch,
  Truck,
} from "lucide-react";
import {
  buildItems,
  daysUntil,
  expiryStatus,
  formatNumber,
  groupDocuments,
  isLowStock,
  realLots,
  warehouseName,
} from "../format.js";
import MovementTable from "../components/MovementTable.jsx";
import { ExpiryBadge } from "../components/lots.jsx";
import { Card, EmptyState, StatCard } from "../components/ui.jsx";

export default function DashboardPage({ stock, movements, warehouses, loading, actions }) {
  const items = buildItems(stock);
  const low = items.filter(isLowStock);
  const outOfStock = items.filter((item) => Number(item.quantity) <= 0);
  const expiring = realLots(stock)
    .filter((lot) => Number(lot.quantity) > 0 && ["soon", "expired"].includes(expiryStatus(lot.expiry_date)))
    .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
  const expiredCount = expiring.filter((lot) => expiryStatus(lot.expiry_date) === "expired").length;
  const pending = groupDocuments(movements.filter((m) => m.movement_type === "OUTGOING" && m.status === "PENDING"));
  const month = new Date().toISOString().slice(0, 7);
  const incomingMonth = movements.filter(
    (m) => m.movement_type === "INCOMING" && String(m.created_at).startsWith(month)
  );
  const show = (value) => (loading ? "…" : formatNumber(value));

  return (
    <div className="page">
      <div className="stats">
        <StatCard
          icon={Boxes}
          label="Items"
          value={show(items.length)}
          hint={outOfStock.length ? `${outOfStock.length} out of stock` : "All items in stock"}
          onClick={() => actions.navigate("stock")}
        />
        <StatCard
          icon={Clock}
          tone="amber"
          label="Pending outgoing"
          value={show(pending.length)}
          hint="Reserved, awaiting dispatch"
          onClick={() => actions.navigate("outgoing")}
        />
        <StatCard
          icon={PackagePlus}
          tone="green"
          label="Received"
          value={show(incomingMonth.length)}
          hint="Incoming records this month"
          onClick={() => actions.navigate("incoming")}
        />
        <StatCard
          icon={CalendarClock}
          tone={expiredCount ? "red" : "amber"}
          label="Expiry alerts"
          value={show(expiring.length)}
          hint={expiredCount ? `${expiredCount} expired lot${expiredCount === 1 ? "" : "s"}` : "Lots expiring within 30 days"}
          onClick={() => actions.navigate("stock", { filter: expiredCount ? "expired" : "soon" })}
        />
        <StatCard
          icon={AlertTriangle}
          tone="red"
          label="Low stock"
          value={show(low.length)}
          hint="At or below minimum"
          onClick={() => actions.navigate("stock", { filter: "low" })}
        />
      </div>

      {actions.canEdit && <div className="quick-actions">
        {actions.canEdit && (
        <button className="quick-action" onClick={() => actions.openMovement("incoming")}>
          <span className="qa-icon tone-green"><PackagePlus size={18} /></span>
          <span><strong>Receive stock</strong><small>Record goods in</small></span>
        </button>
        )}
        {actions.canEdit && (
        <button className="quick-action" onClick={() => actions.openMovement("outgoing")}>
          <span className="qa-icon tone-blue"><Truck size={18} /></span>
          <span><strong>New outgoing</strong><small>Reserve for an order</small></span>
        </button>
        )}
        <button className="quick-action" onClick={() => actions.openMovement("transfer")}>
          <span className="qa-icon tone-violet"><ArrowLeftRight size={18} /></span>
          <span><strong>Transfer</strong><small>Move to a new location</small></span>
        </button>
        {actions.canEdit && (
        <button className="quick-action" onClick={() => actions.openMovement("scrap")}>
          <span className="qa-icon tone-red"><AlertTriangle size={18} /></span>
          <span><strong>Scrap / defect</strong><small>Write off damaged stock</small></span>
        </button>
        )}
      </div>}

      <div className="grid-2">
        <Card
          title="Awaiting dispatch"
          subtitle={`${pending.length} pending order${pending.length === 1 ? "" : "s"}`}
          actions={
            pending.length > 0 && (
              <button className="btn btn-link" onClick={() => actions.navigate("outgoing")}>
                View all <ArrowRight size={14} />
              </button>
            )
          }
          padded={false}
        >
          {pending.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="Nothing waiting" message="All outgoing orders have been dispatched." />
          ) : (
            <ul className="list">
              {pending.slice(0, 5).map((doc) => (
                <li key={doc.key}>
                  <div className="list-main">
                    <strong>{doc.party}</strong>
                    <span>
                      {doc.reference ? `${doc.reference} · ` : ""}
                      {doc.lines.length === 1
                        ? `${doc.lines[0].item_code} · ${formatNumber(doc.lines[0].quantity)} ${doc.lines[0].unit}`
                        : `${doc.lines.length} lines`}
                    </span>
                  </div>
{actions.canEdit && (
                  <button className="btn btn-sm btn-success" onClick={() => actions.dispatchLines(doc.lines, doc)}>
                    Dispatch
                  </button>
)}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title="Low stock"
          subtitle="Items at or below minimum stock"
          actions={
            low.length > 0 && (
              <button className="btn btn-link" onClick={() => actions.navigate("stock", { filter: "low" })}>
                View all <ArrowRight size={14} />
              </button>
            )
          }
          padded={false}
        >
          {low.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="Stock levels healthy" message="No items are below their minimum." />
          ) : (
            <ul className="list">
              {low.slice(0, 5).map((item) => {
                const ratio = Number(item.min_stock) > 0 ? Number(item.quantity) / Number(item.min_stock) : 1;
                return (
                  <li key={item.id}>
                    <div className="list-main">
                      <strong>
                        {item.item_code} <span className="muted">{item.item_name}</span>
                      </strong>
                      <div className="level">
                        <div className="level-bar">
                          <span style={{ width: `${Math.min(ratio, 1) * 100}%` }} />
                        </div>
                        <span className="nowrap">
                          {formatNumber(item.quantity)} / {formatNumber(item.min_stock)} {item.unit}
                        </span>
                      </div>
                    </div>
{actions.canEdit && (
                    <button className="btn btn-sm btn-secondary" onClick={() => actions.openMovement("incoming", { itemId: item.id })}>
                      Receive
                    </button>
)}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {expiring.length > 0 && (
        <Card
          title="Expiry alerts"
          subtitle="Lots with stock that have expired or expire within 30 days — use these first"
          actions={
            <button className="btn btn-link" onClick={() => actions.navigate("stock", { filter: expiredCount ? "expired" : "soon" })}>
              View all <ArrowRight size={14} />
            </button>
          }
          padded={false}
        >
          <ul className="list">
            {expiring.slice(0, 6).map((lot) => (
              <li key={lot.id}>
                <div className="list-main">
                  <strong>
                    {lot.item_code} <span className="muted">{lot.item_name}</span>
                  </strong>
                  <span>
                    {warehouseName(lot.warehouse, warehouses)} · {lot.lot_no ? `Lot ${lot.lot_no}` : "No lot"} ·{" "}
                    {formatNumber(lot.quantity)} {lot.unit}
                  </span>
                </div>
                <ExpiryBadge date={lot.expiry_date} />
                {!actions.canEdit ? null : daysUntil(lot.expiry_date) < 0 ? (
                  <button className="btn btn-sm btn-secondary" onClick={() => actions.openMovement("scrap", { stockId: lot.id })}>
                    Write off
                  </button>
                ) : (
                  <button className="btn btn-sm btn-secondary" onClick={() => actions.openMovement("outgoing", { stockId: lot.id })}>
                    Issue
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card
        title="Recent activity"
        actions={
          <button className="btn btn-link" onClick={() => actions.navigate("history")}>
            Full history <ArrowRight size={14} />
          </button>
        }
        padded={false}
      >
        <MovementTable
          movements={movements.slice(0, 8)}
          columns={["date", "type", "item", "lot", "quantity", "change", "dept", "status"]}
          warehouses={warehouses}
          empty={
            <EmptyState
              icon={PackageSearch}
              title={loading ? "Loading activity…" : "No activity yet"}
              message="Stock movements will appear here as you receive, dispatch and adjust stock."
            />
          }
        />
      </Card>
    </div>
  );
}
