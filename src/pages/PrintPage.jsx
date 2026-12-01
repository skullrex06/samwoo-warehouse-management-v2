import { useEffect } from "react";
import { Printer, X } from "lucide-react";
import { documentKey, formatDate, formatDateTime, formatNumber, groupDocuments, warehouseName } from "../format.js";
import Logo from "../components/Logo.jsx";

const TYPES = {
  do: {
    title: "Delivery Order",
    movementType: "OUTGOING",
    numberLabel: "DO No.",
    partyLabel: "Deliver to",
    signatures: ["Prepared by", "Checked / Issued by", "Received by (name, signature & company chop)"],
  },
  grn: {
    title: "Goods Received Note",
    movementType: "INCOMING",
    numberLabel: "Reference (PO / DO)",
    partyLabel: "Supplier",
    signatures: ["Received by", "Checked by (QC)", "Approved by"],
  },
};

const lineStatus = (m) =>
  m.movement_type === "OUTGOING"
    ? { PENDING: "Pending", COMPLETED: "Dispatched", CANCELLED: "Cancelled" }[m.status]
    : null;

// Print-friendly delivery order / goods received note.
// URL: #/print?type=do|grn&ref=<reference> or &id=<movement id>
export default function PrintPage({ params, movements, warehouses, loading }) {
  const config = TYPES[params.type] ?? TYPES.do;
  const key = params.ref ? `ref:${params.ref}` : `id:${params.id}`;
  const doc = groupDocuments(
    movements.filter((m) => m.movement_type === config.movementType && documentKey(m) === key)
  )[0];

  useEffect(() => {
    document.title = doc ? `${config.title} ${doc.reference ?? ""}`.trim() : config.title;
  }, [doc, config.title]);

  if (!doc) {
    return (
      <div className="print-shell">
        <div className="print-toolbar">
          <button className="btn btn-secondary" onClick={() => window.close()}>
            <X size={15} /> Close
          </button>
        </div>
        <div className="print-sheet">
          <p className="muted">{loading ? "Loading document…" : "Document not found. It may be older than the records loaded."}</p>
        </div>
      </div>
    );
  }

  const lines = doc.lines.filter((m) => m.status !== "CANCELLED");
  const cancelled = doc.lines.length - lines.length;
  const totals = new Map();
  for (const m of lines) totals.set(m.unit ?? "", (totals.get(m.unit ?? "") ?? 0) + Number(m.quantity));
  const completedBy =
    config.movementType === "OUTGOING"
      ? [...new Set(lines.map((m) => m.completed_by).filter(Boolean))].join(", ")
      : "";
  const statusText =
    config.movementType === "OUTGOING"
      ? { PENDING: "Pending dispatch", PARTIAL: "Partly dispatched", COMPLETED: "Dispatched", CANCELLED: "Cancelled" }[doc.status]
      : "Received";

  return (
    <div className="print-shell">
      <div className="print-toolbar">
        <button className="btn btn-primary" onClick={() => window.print()}>
          <Printer size={15} /> Print
        </button>
        <button className="btn btn-secondary" onClick={() => (window.history.length > 1 ? window.history.back() : window.close())}>
          <X size={15} /> Close
        </button>
      </div>

      <article className="print-sheet">
        <header className="doc-header">
          <div className="doc-brand">
            <Logo size={52} />
            <div>
              <strong>SAMWOO COLORANT</strong>
              <span>Warehouse Management</span>
            </div>
          </div>
          <div className="doc-title">
            <h1>{config.title}</h1>
            <span className={`doc-status doc-status-${doc.status.toLowerCase()}`}>{statusText}</span>
          </div>
        </header>

        <section className="doc-info">
          <dl>
            <div>
              <dt>{config.numberLabel}</dt>
              <dd>{doc.reference ?? "—"}</dd>
            </div>
            <div>
              <dt>Date</dt>
              <dd>{formatDateTime(doc.created_at)}</dd>
            </div>
            <div>
              <dt>{config.partyLabel}</dt>
              <dd>{doc.party ?? "—"}</dd>
            </div>
            <div>
              <dt>Prepared by</dt>
              <dd>{doc.created_by ?? "—"}</dd>
            </div>
            {completedBy && (
              <div>
                <dt>Dispatched by</dt>
                <dd>{completedBy}</dd>
              </div>
            )}
          </dl>
        </section>

        <table className="doc-table-print">
          <thead>
            <tr>
              <th>No.</th>
              <th>Item code</th>
              <th>Description</th>
              <th>Department</th>
              <th>Lot no.</th>
              <th>Expiry</th>
              <th className="num">Qty</th>
              <th>Unit</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((m, i) => (
              <tr key={m.id}>
                <td>{i + 1}</td>
                <td className="strong">{m.item_code}</td>
                <td>
                  {m.item_name}
                  {lineStatus(m) && doc.status === "PARTIAL" && <small> ({lineStatus(m)})</small>}
                </td>
                <td>{warehouseName(m.warehouse, warehouses)}</td>
                <td>{m.lot_no ?? "—"}</td>
                <td>{m.expiry_date ? formatDate(m.expiry_date) : "—"}</td>
                <td className="num strong">{formatNumber(m.quantity)}</td>
                <td>{m.unit}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={6}>
                Total {lines.length} line{lines.length === 1 ? "" : "s"}
                {cancelled ? ` (${cancelled} cancelled line${cancelled === 1 ? "" : "s"} not shown)` : ""}
              </td>
              <td className="num strong" colSpan={2}>
                {[...totals].map(([unit, qty]) => `${formatNumber(qty)} ${unit}`).join(" + ")}
              </td>
            </tr>
          </tfoot>
        </table>

        {doc.lines[0].notes && (
          <p className="doc-notes-print">
            <strong>Notes:</strong> {doc.lines[0].notes}
          </p>
        )}

        <section className="doc-signatures">
          {config.signatures.map((label, i) => (
            <div key={label}>
              <div className="sig-line">{i === 0 && doc.created_by ? <span>{doc.created_by}</span> : null}</div>
              <strong>{label}</strong>
              <span>Date:</span>
            </div>
          ))}
        </section>

        <footer className="doc-footer">
          Printed {formatDateTime(new Date().toISOString().slice(0, 19).replace("T", " "))} · Samwoo Colorant Warehouse Management
        </footer>
      </article>
    </div>
  );
}
