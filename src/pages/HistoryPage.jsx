import { useState } from "react";
import { Download } from "lucide-react";
import { formatDateTime, matchesSearch, movementTypeLabels, statusLabels } from "../format.js";
import ModulePanel from "../components/ModulePanel.jsx";
import MovementTable from "../components/MovementTable.jsx";

const csvColumns = [
  ["Date", (m) => formatDateTime(m.created_at)],
  ["Type", (m) => movementTypeLabels[m.movement_type] ?? m.movement_type],
  ["Status", (m) => statusLabels[m.status] ?? m.status],
  ["Item Code", (m) => m.item_code],
  ["Item Name", (m) => m.item_name],
  ["Quantity", (m) => m.quantity],
  ["Unit", (m) => m.unit],
  ["Stock Change", (m) => m.quantity_change],
  ["From", (m) => m.from_location],
  ["To", (m) => m.to_location],
  ["Party", (m) => m.party],
  ["Reference", (m) => m.reference],
  ["Reason", (m) => m.reason],
  ["Notes", (m) => m.notes],
];

function toCsv(rows) {
  const escape = (value) => {
    const text = value == null ? "" : String(value);
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [
    csvColumns.map(([label]) => label).join(","),
    ...rows.map((m) => csvColumns.map(([, get]) => escape(get(m))).join(",")),
  ].join("\n");
}

export default function HistoryPage({ movements, loading, error, onRefresh }) {
  const [search, setSearch] = useState("");
  const [type, setType] = useState("ALL");

  const visible = movements.filter(
    (m) => (type === "ALL" || m.movement_type === type) && matchesSearch(m, search)
  );

  function exportCsv() {
    const blob = new Blob([`﻿${toCsv(visible)}`], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `movement-history-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <ModulePanel
      title="Movement History"
      subtitle={`${visible.length} daripada ${movements.length} rekod pergerakan stok.`}
      onRefresh={onRefresh}
      loading={loading}
      search={search}
      onSearch={setSearch}
      filters={
        <>
          <select
            className="filter-select"
            value={type}
            onChange={(event) => setType(event.target.value)}
          >
            <option value="ALL">All types</option>
            {Object.entries(movementTypeLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <button
            className="secondary-button"
            onClick={exportCsv}
            disabled={visible.length === 0}
          >
            <Download size={16} /> Export CSV
          </button>
        </>
      }
    >
      {error && <p className="error-message">{error}</p>}

      <MovementTable
        movements={visible}
        columns={["date", "type", "item", "quantity", "change", "details", "reference", "status"]}
        emptyMessage={loading ? "Loading…" : "Tiada rekod pergerakan."}
      />
    </ModulePanel>
  );
}
