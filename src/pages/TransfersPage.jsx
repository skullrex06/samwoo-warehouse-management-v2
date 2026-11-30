import { useState } from "react";
import { apiRequest } from "../api.js";
import { matchesSearch } from "../format.js";
import ModulePanel from "../components/ModulePanel.jsx";
import MovementForm from "../components/MovementForm.jsx";
import MovementTable from "../components/MovementTable.jsx";

const fields = [
  { name: "to_location", label: "New Location", required: true, placeholder: "Contoh: B-2-1" },
  { name: "reference", label: "Reference" },
  { name: "notes", label: "Notes", wide: true },
];

export default function TransfersPage({ stock, movements, loading, error, onRefresh, onChanged }) {
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");

  const transfers = movements.filter(
    (m) => m.movement_type === "TRANSFER" && matchesSearch(m, search)
  );

  async function transfer(values) {
    await apiRequest("/api/movements/transfer", { method: "POST", body: values });
    setShowForm(false);
    await onChanged();
  }

  return (
    <ModulePanel
      title="Location Transfers"
      subtitle="Pindahkan item ke lokasi lain dalam gudang. Seluruh kuantiti item dipindahkan."
      actionLabel={showForm ? null : "New Transfer"}
      onAction={() => setShowForm(true)}
      onRefresh={onRefresh}
      loading={loading}
      search={search}
      onSearch={setSearch}
    >
      {showForm && (
        <MovementForm
          title="Transfer Item"
          stock={stock}
          fields={fields}
          submitLabel="Save Transfer"
          showAvailable={false}
          onSubmit={transfer}
          onCancel={() => setShowForm(false)}
        />
      )}

      {error && <p className="error-message">{error}</p>}

      <MovementTable
        movements={transfers}
        columns={["date", "item", "quantity", "from", "to", "reference", "notes"]}
        emptyMessage={loading ? "Loading…" : "Tiada rekod pemindahan."}
      />
    </ModulePanel>
  );
}
