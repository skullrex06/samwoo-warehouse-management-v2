import { AlertTriangle, ArrowLeftRight, PackagePlus, Truck } from "lucide-react";

// One definition per movement type: form fields, endpoint and wording.
export const movementKinds = {
  incoming: {
    title: "Receive stock",
    subtitle: "Goods received are added to on-hand quantity immediately.",
    icon: PackagePlus,
    endpoint: "/api/movements/incoming",
    submitLabel: "Receive stock",
    quantityLabel: "Quantity received",
    effect: (qty) => qty,
    fields: [
      { name: "party", label: "Supplier", placeholder: "e.g. Syarikat Besi Jaya" },
      { name: "reference", label: "PO / DO number", placeholder: "e.g. PO-2026-014" },
      { name: "notes", label: "Notes", textarea: true },
    ],
    success: (m) => `Received ${m.quantity} ${m.unit ?? ""} of ${m.item_code}.`,
  },
  outgoing: {
    title: "New outgoing order",
    subtitle: "Quantity is reserved now and deducted when you dispatch the order.",
    icon: Truck,
    endpoint: "/api/movements/outgoing",
    submitLabel: "Create & reserve",
    quantityLabel: "Quantity",
    limitToAvailable: true,
    effect: () => 0,
    reserves: true,
    fields: [
      { name: "party", label: "Customer / destination", required: true, placeholder: "e.g. Kilang Perak Sdn Bhd" },
      { name: "reference", label: "DO number", placeholder: "e.g. DO-1001" },
      { name: "notes", label: "Notes", textarea: true },
    ],
    success: (m) => `Order created: ${m.quantity} ${m.unit ?? ""} of ${m.item_code} reserved.`,
  },
  transfer: {
    title: "Transfer location",
    subtitle: "Moves the whole item to a new location in the warehouse.",
    icon: ArrowLeftRight,
    endpoint: "/api/movements/transfer",
    submitLabel: "Transfer item",
    noQuantity: true,
    fields: [
      { name: "to_location", label: "New location", required: true, placeholder: "e.g. B-2-1", locationList: true },
      { name: "reference", label: "Reference" },
      { name: "notes", label: "Notes", textarea: true },
    ],
    success: (m) => `${m.item_code} moved to ${m.to_location}.`,
  },
  scrap: {
    title: "Record scrap / defect",
    subtitle: "Removes damaged or disposed quantity from stock.",
    icon: AlertTriangle,
    endpoint: "/api/movements/scrap",
    submitLabel: "Record",
    quantityLabel: "Quantity",
    limitToAvailable: true,
    effect: (qty) => -qty,
    fields: [
      {
        name: "type",
        label: "Type",
        required: true,
        defaultValue: "DEFECT",
        choices: [
          { value: "DEFECT", label: "Defect", hint: "Damaged or faulty" },
          { value: "SCRAP", label: "Scrap", hint: "Disposed / written off" },
        ],
      },
      { name: "reason", label: "Reason", required: true, placeholder: "e.g. Rusted thread, broken in transit" },
      { name: "reference", label: "Reference" },
      { name: "notes", label: "Notes", textarea: true },
    ],
    success: (m) => `${m.movement_type === "SCRAP" ? "Scrap" : "Defect"} recorded: ${m.quantity} ${m.unit ?? ""} of ${m.item_code}.`,
  },
};
