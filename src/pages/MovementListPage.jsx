import { useState } from "react";
import { Download } from "lucide-react";
import { formatDateTime, matchesSearch, movementTypeLabels, statusLabels, warehouseName } from "../format.js";
import MovementTable from "../components/MovementTable.jsx";
import { DepartmentSelect } from "../components/lots.jsx";
import { downloadCsv } from "../csv.js";
import { Card, EmptyState, SearchInput, Segmented, Toolbar } from "../components/ui.jsx";

const csvColumnsFor = (warehouses) => [
  ["Date", (m) => formatDateTime(m.created_at)],
  ["Type", (m) => movementTypeLabels[m.movement_type] ?? m.movement_type],
  ["Status", (m) => statusLabels[m.status] ?? m.status],
  ["Item Code", (m) => m.item_code],
  ["Item Name", (m) => m.item_name],
  ["Quantity", (m) => m.quantity],
  ["Unit", (m) => m.unit],
  ["Stock Change", (m) => m.quantity_change],
  ["Department", (m) => warehouseName(m.warehouse, warehouses)],
  ["To Department", (m) => (m.to_warehouse ? warehouseName(m.to_warehouse, warehouses) : "")],
  ["Lot No", (m) => m.lot_no],
  ["Expiry Date", (m) => m.expiry_date],
  ["From", (m) => m.from_location],
  ["To", (m) => m.to_location],
  ["Party", (m) => m.party],
  ["Reference", (m) => m.reference],
  ["Reason", (m) => m.reason],
  ["Notes", (m) => m.notes],
  ["By", (m) => m.created_by],
  ["Completed By", (m) => m.completed_by],
];

// Generic list of movements for one module: search, segment filter, table, export.
export default function MovementListPage({
  movements,
  warehouses = [],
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
  toolbarActions,
}) {
  const [search, setSearch] = useState("");
  const [segment, setSegment] = useState(defaultSegment ?? segments?.[0]?.value);
  const [department, setDepartment] = useState("");

  const scoped = movements.filter(
    (m) =>
      types.includes(m.movement_type) &&
      (!department || m.warehouse === department || m.to_warehouse === department)
  );
  const active = segments?.find((s) => s.value === segment);
  const rows = scoped.filter((m) => (!active || active.match(m)) && matchesSearch(m, search));

  return (
    <div className="page">
      <Card padded={false}>
        <div className="card-toolbar">
          <Toolbar>
            <SearchInput value={search} onChange={setSearch} placeholder="Search item, lot, reference, party…" />
            <DepartmentSelect
              className="filter-select"
              warehouses={warehouses}
              value={department}
              onChange={setDepartment}
              allowAll
            />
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
            {(exportName || toolbarActions) && (
              <div className="toolbar-end">
                {toolbarActions}
                {exportName && (
                  <button
                    className="btn btn-secondary"
                    onClick={() => downloadCsv(exportName, csvColumnsFor(warehouses), rows)}
                    disabled={rows.length === 0}
                  >
                    <Download size={15} /> Export CSV
                  </button>
                )}
              </div>
            )}
          </Toolbar>
        </div>

        <MovementTable
          movements={rows}
          columns={columns}
          renderActions={renderActions}
          warehouses={warehouses}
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
