import { useState } from "react";
import { Download } from "lucide-react";
import { formatDateTime, matchesSearch, movementTypeLabels, statusLabels } from "../format.js";
import MovementTable from "../components/MovementTable.jsx";
import { Card, EmptyState, SearchInput, Segmented, Toolbar } from "../components/ui.jsx";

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

function downloadCsv(rows, name) {
  const escape = (value) => {
    const text = value == null ? "" : String(value);
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const csv = [
    csvColumns.map(([label]) => label).join(","),
    ...rows.map((m) => csvColumns.map(([, get]) => escape(get(m))).join(",")),
  ].join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
  link.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

// Generic list of movements for one module: search, segment filter, table, export.
export default function MovementListPage({
  movements,
  loading,
  types,
  segments,
  defaultSegment,
  columns,
  renderActions,
  emptyIcon,
  emptyTitle,
  emptyMessage,
  emptyAction,
  exportName,
}) {
  const [search, setSearch] = useState("");
  const [segment, setSegment] = useState(defaultSegment ?? segments?.[0]?.value);

  const scoped = movements.filter((m) => types.includes(m.movement_type));
  const active = segments?.find((s) => s.value === segment);
  const rows = scoped.filter((m) => (!active || active.match(m)) && matchesSearch(m, search));

  return (
    <div className="page">
      <Card padded={false}>
        <div className="card-toolbar">
          <Toolbar>
            <SearchInput value={search} onChange={setSearch} placeholder="Search item, reference, party…" />
            {segments && (
              <Segmented
                value={segment}
                onChange={setSegment}
                options={segments.map((s) => ({
                  value: s.value,
                  label: s.label,
                  count: scoped.filter(s.match).length,
                }))}
              />
            )}
            {exportName && (
              <button
                className="btn btn-secondary"
                onClick={() => downloadCsv(rows, exportName)}
                disabled={rows.length === 0}
              >
                <Download size={15} /> Export CSV
              </button>
            )}
          </Toolbar>
        </div>

        <MovementTable
          movements={rows}
          columns={columns}
          renderActions={renderActions}
          empty={
            scoped.length === 0 && !loading ? (
              <EmptyState icon={emptyIcon} title={emptyTitle} message={emptyMessage} action={emptyAction} />
            ) : (
              <EmptyState
                icon={emptyIcon}
                title={loading ? "Loading…" : "No matching records"}
                message={loading ? null : "Try a different search or filter."}
              />
            )
          }
        />
        {rows.length > 0 && (
          <div className="card-foot">
            Showing {rows.length} of {scoped.length} records
          </div>
        )}
      </Card>
    </div>
  );
}
