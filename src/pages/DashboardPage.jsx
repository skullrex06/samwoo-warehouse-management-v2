import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Clock,
  PackagePlus,
  PackageSearch,
  Truck,
} from "lucide-react";
import { availableQuantity, formatNumber, isLowStock } from "../format.js";
import MovementTable from "../components/MovementTable.jsx";
import { Card, EmptyState, StatCard } from "../components/ui.jsx";

export default function DashboardPage({ stock, movements, loading, actions }) {
  const low = stock.filter(isLowStock);
  const outOfStock = stock.filter((item) => Number(item.quantity) <= 0);
  const pending = movements.filter((m) => m.movement_type === "OUTGOING" && m.status === "PENDING");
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
          label="Stock items"
          value={show(stock.length)}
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
          label="Received this month"
          value={show(incomingMonth.length)}
          hint="Incoming records"
          onClick={() => actions.navigate("incoming")}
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

      <div className="quick-actions">
        <button className="quick-action" onClick={() => actions.openMovement("incoming")}>
          <span className="qa-icon tone-green"><PackagePlus size={18} /></span>
          <span><strong>Receive stock</strong><small>Record goods in</small></span>
        </button>
        <button className="quick-action" onClick={() => actions.openMovement("outgoing")}>
          <span className="qa-icon tone-blue"><Truck size={18} /></span>
          <span><strong>New outgoing</strong><small>Reserve for an order</small></span>
        </button>
        <button className="quick-action" onClick={() => actions.openMovement("transfer")}>
          <span className="qa-icon tone-violet"><ArrowLeftRight size={18} /></span>
          <span><strong>Transfer</strong><small>Move to a new location</small></span>
        </button>
        <button className="quick-action" onClick={() => actions.openMovement("scrap")}>
          <span className="qa-icon tone-red"><AlertTriangle size={18} /></span>
          <span><strong>Scrap / defect</strong><small>Write off damaged stock</small></span>
        </button>
      </div>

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
              {pending.slice(0, 5).map((m) => (
                <li key={m.id}>
                  <div className="list-main">
                    <strong>{m.party}</strong>
                    <span>
                      {m.item_code} · {formatNumber(m.quantity)} {m.unit}
                      {m.reference ? ` · ${m.reference}` : ""}
                    </span>
                  </div>
                  <button className="btn btn-sm btn-success" onClick={() => actions.dispatch(m)}>
                    Dispatch
                  </button>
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
                          {formatNumber(availableQuantity(item))} / {formatNumber(item.min_stock)} {item.unit}
                        </span>
                      </div>
                    </div>
                    <button className="btn btn-sm btn-secondary" onClick={() => actions.openMovement("incoming", item.id)}>
                      Receive
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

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
          columns={["date", "type", "item", "quantity", "change", "status"]}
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
