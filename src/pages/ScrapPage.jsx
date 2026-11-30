import { useState } from "react";
import { apiRequest } from "../api.js";
import { formatNumber, matchesSearch } from "../format.js";
import ModulePanel from "../components/ModulePanel.jsx";
import MovementForm from "../components/MovementForm.jsx";
import MovementTable from "../components/MovementTable.jsx";

const fields = [
  {
    name: "type",
    label: "Type",
    required: true,
    defaultValue: "DEFECT",
    options: [
      { value: "DEFECT", label: "Defect (rosak / cacat)" },
      { value: "SCRAP", label: "Scrap (dilupuskan)" },
    ],
  },
  { name: "quantity", label: "Quantity", type: "number", required: true },
  { name: "reason", label: "Reason", required: true, placeholder: "Contoh: Karat, pecah semasa penghantaran" },
  { name: "reference", label: "Reference" },
  { name: "notes", label: "Notes", wide: true },
];

const typeFilters = [
  { value: "ALL", label: "All" },
  { value: "DEFECT", label: "Defect" },
  { value: "SCRAP", label: "Scrap" },
];

export default function ScrapPage({ stock, movements, loading, error, onRefresh, onChanged }) {
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("ALL");

  const records = movements.filter(
    (m) => m.movement_type === "SCRAP" || m.movement_type === "DEFECT"
  );
  const visible = records.filter(
    (m) => (type === "ALL" || m.movement_type === type) && matchesSearch(m, search)
  );
  const totalRecords = (t) => records.filter((m) => m.movement_type === t).length;

  async function record(values) {
    await apiRequest("/api/movements/scrap", { method: "POST", body: values });
    setShowForm(false);
    await onChanged();
  }

  return (
    <ModulePanel
      title="Scrap & Defect"
      subtitle="Rekod barang rosak atau dilupuskan. Kuantiti akan ditolak daripada stok."
      actionLabel={showForm ? null : "Record Scrap / Defect"}
      onAction={() => setShowForm(true)}
      onRefresh={onRefresh}
      loading={loading}
      search={search}
      onSearch={setSearch}
      filters={
        <div className="segmented">
          {typeFilters.map(({ value, label }) => (
            <button
              key={value}
              className={type === value ? "active" : ""}
              onClick={() => setType(value)}
            >
              {label}{" "}
              <span>{value === "ALL" ? records.length : totalRecords(value)}</span>
            </button>
          ))}
        </div>
      }
    >
      {showForm && (
        <MovementForm
          title="Record Scrap / Defect"
          stock={stock}
          fields={fields}
          submitLabel="Save Record"
          onSubmit={record}
          onCancel={() => setShowForm(false)}
        />
      )}

      {error && <p className="error-message">{error}</p>}

      {visible.length > 0 && (
        <p className="empty-state">
          Jumlah kuantiti dipaparkan:{" "}
          <strong>{formatNumber(visible.reduce((sum, m) => sum + Number(m.quantity), 0))}</strong>
        </p>
      )}

      <MovementTable
        movements={visible}
        columns={["date", "type", "item", "quantity", "reason", "from", "reference", "notes"]}
        emptyMessage={loading ? "Loading…" : "Tiada rekod scrap atau defect."}
      />
    </ModulePanel>
  );
}
