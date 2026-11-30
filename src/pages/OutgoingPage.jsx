import { useState } from "react";
import { apiRequest } from "../api.js";
import { matchesSearch } from "../format.js";
import ModulePanel from "../components/ModulePanel.jsx";
import MovementForm from "../components/MovementForm.jsx";
import MovementTable from "../components/MovementTable.jsx";

const fields = [
  { name: "quantity", label: "Quantity", type: "number", required: true },
  { name: "party", label: "Customer / Destination", required: true },
  { name: "reference", label: "Reference (DO No.)", placeholder: "Contoh: DO-2026-001" },
  { name: "notes", label: "Notes", wide: true },
];

const statusFilters = [
  { value: "PENDING", label: "Pending" },
  { value: "COMPLETED", label: "Dispatched" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "ALL", label: "All" },
];

export default function OutgoingPage({ stock, movements, loading, error, onRefresh, onChanged }) {
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("PENDING");
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState("");

  const outgoing = movements.filter((m) => m.movement_type === "OUTGOING");
  const counts = Object.fromEntries(
    statusFilters.map(({ value }) => [
      value,
      value === "ALL" ? outgoing.length : outgoing.filter((m) => m.status === value).length,
    ])
  );
  const visible = outgoing.filter(
    (m) => (status === "ALL" || m.status === status) && matchesSearch(m, search)
  );

  async function createOrder(values) {
    await apiRequest("/api/movements/outgoing", { method: "POST", body: values });
    setShowForm(false);
    setStatus("PENDING");
    await onChanged();
  }

  async function runAction(movement, action) {
    const message =
      action === "dispatch"
        ? `Sahkan penghantaran ${movement.quantity} ${movement.unit ?? ""} ${movement.item_code} kepada ${movement.party}? Stok akan ditolak.`
        : `Batalkan pesanan keluar ${movement.item_code} untuk ${movement.party}? Kuantiti reserved akan dilepaskan.`;
    if (!window.confirm(message)) return;

    setBusyId(movement.id);
    setActionError("");
    try {
      await apiRequest(`/api/movements/${movement.id}/${action}`, { method: "POST" });
      await onChanged();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ModulePanel
      title="Outgoing Orders"
      subtitle="Pesanan baharu akan reserve stok. Stok hanya ditolak selepas Dispatch."
      actionLabel={showForm ? null : "New Outgoing"}
      onAction={() => setShowForm(true)}
      onRefresh={onRefresh}
      loading={loading}
      search={search}
      onSearch={setSearch}
      filters={
        <div className="segmented">
          {statusFilters.map(({ value, label }) => (
            <button
              key={value}
              className={status === value ? "active" : ""}
              onClick={() => setStatus(value)}
            >
              {label} <span>{counts[value]}</span>
            </button>
          ))}
        </div>
      }
    >
      {showForm && (
        <MovementForm
          title="New Outgoing Order"
          stock={stock}
          fields={fields}
          submitLabel="Create & Reserve"
          onSubmit={createOrder}
          onCancel={() => setShowForm(false)}
        />
      )}

      {(error || actionError) && <p className="error-message">{error || actionError}</p>}

      <MovementTable
        movements={visible}
        columns={["date", "item", "quantity", "customer", "reference", "from", "status"]}
        emptyMessage={loading ? "Loading…" : "Tiada pesanan keluar untuk penapis ini."}
        renderActions={(m) =>
          m.status === "PENDING" ? (
            <div className="row-actions">
              <button
                className="small-button"
                disabled={busyId === m.id}
                onClick={() => runAction(m, "dispatch")}
              >
                Dispatch
              </button>
              <button
                className="small-button ghost"
                disabled={busyId === m.id}
                onClick={() => runAction(m, "cancel")}
              >
                Cancel
              </button>
            </div>
          ) : null
        }
      />
    </ModulePanel>
  );
}
