import { useState } from "react";
import { apiRequest } from "../api.js";
import { matchesSearch } from "../format.js";
import ModulePanel from "../components/ModulePanel.jsx";
import MovementForm from "../components/MovementForm.jsx";
import MovementTable from "../components/MovementTable.jsx";

const fields = [
  { name: "quantity", label: "Quantity Received", type: "number", required: true },
  { name: "party", label: "Supplier", placeholder: "Nama pembekal" },
  { name: "reference", label: "Reference (PO / DO No.)", placeholder: "Contoh: PO-2026-001" },
  { name: "notes", label: "Notes", wide: true },
];

export default function IncomingPage({ stock, movements, loading, error, onRefresh, onChanged }) {
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");

  const incoming = movements.filter(
    (m) => m.movement_type === "INCOMING" && matchesSearch(m, search)
  );

  async function receive(values) {
    await apiRequest("/api/movements/incoming", { method: "POST", body: values });
    setShowForm(false);
    await onChanged();
  }

  return (
    <ModulePanel
      title="Incoming Stock"
      subtitle="Rekod barang yang diterima. Kuantiti stok akan ditambah serta-merta."
      actionLabel={showForm ? null : "Receive Stock"}
      onAction={() => setShowForm(true)}
      onRefresh={onRefresh}
      loading={loading}
      search={search}
      onSearch={setSearch}
    >
      {showForm && (
        <MovementForm
          title="Receive Stock"
          stock={stock}
          fields={fields}
          submitLabel="Save Incoming"
          showAvailable={false}
          onSubmit={receive}
          onCancel={() => setShowForm(false)}
        />
      )}

      {error && <p className="error-message">{error}</p>}

      <MovementTable
        movements={incoming}
        columns={["date", "item", "quantity", "supplier", "reference", "to", "notes"]}
        emptyMessage={loading ? "Loading…" : "Tiada rekod barang masuk."}
      />
    </ModulePanel>
  );
}
