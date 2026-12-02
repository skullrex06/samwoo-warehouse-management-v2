// Stock movements on stock lots: incoming, outgoing (pending -> dispatched /
// cancelled), transfers between departments/locations, scrap & defect, and
// adjustments. Every change is recorded in stock_movements.

import { HttpError, dateOrNull, getLot, readJson, requireWarehouse, text } from "./db.js";

const LOT_SELECT_FOR_CHECK = `
  SELECT l.id, l.quantity, l.reserved_quantity, l.lot_no, i.item_code, i.unit
  FROM stock_lots l JOIN items i ON i.id = l.item_id`;

export { HttpError };

export const MOVEMENT_TYPES = ["INCOMING", "OUTGOING", "TRANSFER", "SCRAP", "DEFECT", "ADJUSTMENT"];

function positiveQuantity(value) {
  const number = Number(value);
  if (value === "" || value == null || !Number.isFinite(number) || number <= 0) {
    throw new HttpError(400, "Kuantiti mesti nombor lebih daripada 0.");
  }
  return number;
}

function positiveId(value, message) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, message);
  return id;
}

// Inserts a movement row, copying item and lot details from the given lot.
// The row is only inserted when the lot matches `condition`.
function insertMovement(env, fields, condition = "", conditionParams = [], requestId = null) {
  const status = fields.status ?? "COMPLETED";
  return env.DB
    .prepare(
      `INSERT INTO stock_movements
        (movement_type, status, stock_id, item_code, item_name, unit,
         quantity, quantity_change, from_location, to_location,
         reference, party, reason, notes, completed_at, request_id,
         created_by, completed_by, warehouse, to_warehouse, to_stock_id, lot_no, expiry_date)
       SELECT ?, ?, l.id, i.item_code, i.item_name, i.unit,
         ?, ?, ?, ?, ?, ?, ?, ?,
         CASE WHEN ? = 'COMPLETED' THEN datetime('now') ELSE NULL END, ?,
         ?, CASE WHEN ? = 'COMPLETED' THEN ? ELSE NULL END,
         l.warehouse, ?, ?, NULLIF(l.lot_no, ''), l.expiry_date
       FROM stock_lots l
       JOIN items i ON i.id = l.item_id
       WHERE l.id = ?${condition ? ` AND (${condition})` : ""}
       RETURNING *`
    )
    .bind(
      fields.movement_type,
      status,
      fields.quantity,
      fields.quantity_change ?? 0,
      fields.from_location ?? null,
      fields.to_location ?? null,
      fields.reference ?? null,
      fields.party ?? null,
      fields.reason ?? null,
      fields.notes ?? null,
      status,
      requestId,
      fields.created_by ?? null,
      status,
      fields.created_by ?? null,
      fields.to_warehouse ?? null,
      fields.to_stock_id ?? null,
      fields.stock_id,
      ...conditionParams
    );
}

// Atomically records a movement and applies its effect on stock lots.
// The movement is inserted only if the lot passes `condition`; each stock
// UPDATE only runs if that movement row exists (matched by a one-off token).
// D1 runs a batch as one transaction, so they succeed or fail together.
async function applyMovement(env, { fields, condition = "", conditionParams = [], updates, failure }) {
  const requestId = crypto.randomUUID();
  const guarded = updates.map(({ lotId, set, params }) =>
    env.DB
      .prepare(
        `UPDATE stock_lots SET ${set}, updated_at = datetime('now')
         WHERE id = ? AND EXISTS (SELECT 1 FROM stock_movements WHERE request_id = ?)`
      )
      .bind(...params, lotId, requestId)
  );
  const [insertResult] = await env.DB.batch([
    insertMovement(env, fields, condition, conditionParams, requestId),
    ...guarded,
  ]);
  const movement = insertResult.results?.[0];
  if (!movement) throw failure;
  return movement;
}

export async function logAdjustment(env, lotId, change, notes, actor) {
  if (!change) return;
  await insertMovement(env, {
    created_by: actor ?? null,
    movement_type: "ADJUSTMENT",
    stock_id: lotId,
    quantity: Math.abs(change),
    quantity_change: change,
    notes,
  }).all();
}

export async function hasPendingOutgoing(env, lotIds) {
  const ids = Array.isArray(lotIds) ? lotIds : [lotIds];
  if (!ids.length) return false;
  const row = await env.DB
    .prepare(
      `SELECT COUNT(*) AS count FROM stock_movements
       WHERE movement_type = 'OUTGOING' AND status = 'PENDING'
         AND stock_id IN (SELECT value FROM json_each(?))`
    )
    .bind(JSON.stringify(ids))
    .first();
  return Number(row?.count) > 0;
}

export async function listMovements(env, url) {
  const conditions = [];
  const params = [];

  const types = (url.searchParams.get("type") || "")
    .split(",")
    .map((t) => t.trim().toUpperCase())
    .filter((t) => MOVEMENT_TYPES.includes(t));
  if (types.length) {
    conditions.push(`movement_type IN (${types.map(() => "?").join(",")})`);
    params.push(...types);
  }

  const status = (url.searchParams.get("status") || "").toUpperCase();
  if (["PENDING", "COMPLETED", "CANCELLED"].includes(status)) {
    conditions.push("status = ?");
    params.push(status);
  }

  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 300, 1), 2000);
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const { results } = await env.DB
    .prepare(`SELECT * FROM stock_movements ${where} ORDER BY id DESC LIMIT ${limit}`)
    .bind(...params)
    .all();
  return results;
}

// Receives stock into (item, department, lot), creating the lot if needed.
export async function createIncoming(env, request, user) {
  const body = await readJson(request);
  const itemId = positiveId(body.item_id, "Sila pilih item.");
  const quantity = positiveQuantity(body.quantity);
  const warehouse = await requireWarehouse(env, body.warehouse);
  const lotNo = text(body.lot_no) ?? "";
  if (lotNo.length > 60) throw new HttpError(400, "No. lot terlalu panjang.");
  const expiry = dateOrNull(body.expiry_date);
  const location = text(body.location);

  const item = await env.DB.prepare("SELECT id FROM items WHERE id = ?").bind(itemId).first();
  if (!item) throw new HttpError(404, "Item tidak dijumpai.");

  const existing = await env.DB
    .prepare("SELECT * FROM stock_lots WHERE item_id = ? AND warehouse = ? AND lot_no = ?")
    .bind(itemId, warehouse, lotNo)
    .first();
  if (existing?.expiry_date && expiry && existing.expiry_date !== expiry) {
    throw new HttpError(
      409,
      `Lot ${lotNo || "(tiada lot)"} sudah wujud dengan tarikh luput ${existing.expiry_date}. Guna no. lot lain atau tarikh yang sama.`
    );
  }

  let lotId = existing?.id;
  if (!lotId) {
    const created = await env.DB
      .prepare(
        `INSERT INTO stock_lots (item_id, warehouse, lot_no, expiry_date, location)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (item_id, warehouse, lot_no) DO UPDATE SET updated_at = updated_at
         RETURNING id`
      )
      .bind(itemId, warehouse, lotNo, expiry, location)
      .first();
    lotId = created.id;
  }

  return applyMovement(env, {
    fields: {
      created_by: user?.name,
      movement_type: "INCOMING",
      stock_id: lotId,
      quantity,
      quantity_change: quantity,
      to_location: location ?? existing?.location ?? null,
      party: text(body.party),
      reference: text(body.reference),
      notes: text(body.notes),
    },
    updates: [
      {
        lotId,
        set: "quantity = quantity + ?, expiry_date = COALESCE(expiry_date, ?), location = COALESCE(location, ?)",
        params: [quantity, expiry, location],
      },
    ],
    failure: new HttpError(404, "Rekod stok tidak dijumpai."),
  });
}

const MAX_ORDER_LINES = 50;

// SQLite raises "malformed JSON" for json('x'): used to abort a batch (and roll
// back the whole transaction) when a guard condition fails.
const abortUnless = (condition) => `SELECT json(CASE WHEN ${condition} THEN '{}' ELSE 'abort' END)`;
const isAbort = (error) => /malformed JSON/i.test(error?.message ?? "");

async function nextReference(env, prefix) {
  const day = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  const base = `${prefix}-${day}-`;
  const row = await env.DB
    .prepare("SELECT COUNT(DISTINCT reference) AS n FROM stock_movements WHERE reference LIKE ? || '%'")
    .bind(base)
    .first();
  return `${base}${String(Number(row?.n ?? 0) + 1).padStart(3, "0")}`;
}

// Creates an outgoing order with one or more lines (lot + quantity). Every
// line is reserved now; stock is deducted on dispatch. All lines succeed or
// none do. Accepts { lines: [{ stock_id, quantity }] } or a single
// { stock_id, quantity }.
export async function createOutgoing(env, request, user) {
  const body = await readJson(request);
  const party = text(body.party);
  if (!party) throw new HttpError(400, "Sila isi pelanggan / destinasi.");

  const rawLines = Array.isArray(body.lines) && body.lines.length ? body.lines : [{ stock_id: body.stock_id, quantity: body.quantity }];
  if (rawLines.length > MAX_ORDER_LINES) throw new HttpError(400, `Maksimum ${MAX_ORDER_LINES} baris setiap pesanan.`);
  const lines = rawLines.map((line) => ({
    sid: positiveId(line.stock_id, "Sila pilih lot stok untuk setiap baris."),
    q: positiveQuantity(line.quantity),
  }));
  const linesJson = JSON.stringify(lines);

  // Friendly per-lot check first (the batch re-checks atomically).
  const { results: lots } = await env.DB
    .prepare(
      `${LOT_SELECT_FOR_CHECK}
       WHERE l.id IN (SELECT json_extract(value, '$.sid') FROM json_each(?))`
    )
    .bind(linesJson)
    .all();
  const lotById = new Map(lots.map((l) => [l.id, l]));
  const requested = new Map();
  for (const line of lines) requested.set(line.sid, (requested.get(line.sid) ?? 0) + line.q);
  for (const [sid, q] of requested) {
    const lot = lotById.get(sid);
    if (!lot) throw new HttpError(404, "Rekod stok tidak dijumpai.");
    const available = Number(lot.quantity) - Number(lot.reserved_quantity);
    if (q > available) {
      throw new HttpError(
        409,
        `Stok tidak mencukupi untuk ${lot.item_code}${lot.lot_no ? ` lot ${lot.lot_no}` : ""}. Tersedia: ${available} ${lot.unit}.`
      );
    }
  }

  const reference = text(body.reference) ?? (await nextReference(env, "DO"));
  const notes = text(body.notes);
  const agg = `SELECT json_extract(value, '$.sid') AS sid, SUM(json_extract(value, '$.q')) AS q FROM json_each(?) GROUP BY 1`;

  try {
    const results = await env.DB.batch([
      env.DB
        .prepare(
          abortUnless(`NOT EXISTS (
            SELECT 1 FROM (${agg}) a LEFT JOIN stock_lots l ON l.id = a.sid
            WHERE l.id IS NULL OR l.quantity - l.reserved_quantity < a.q)`)
        )
        .bind(linesJson),
      env.DB
        .prepare(
          `INSERT INTO stock_movements
             (movement_type, status, stock_id, item_code, item_name, unit, quantity, quantity_change,
              from_location, reference, party, notes, created_by, warehouse, lot_no, expiry_date)
           SELECT 'OUTGOING', 'PENDING', l.id, i.item_code, i.item_name, i.unit,
             json_extract(j.value, '$.q'), 0, l.location, ?, ?, ?, ?, l.warehouse, NULLIF(l.lot_no, ''), l.expiry_date
           FROM json_each(?) j
           JOIN stock_lots l ON l.id = json_extract(j.value, '$.sid')
           JOIN items i ON i.id = l.item_id
           ORDER BY j.key
           RETURNING *`
        )
        .bind(reference, party, notes, user?.name ?? null, linesJson),
      env.DB
        .prepare(
          `UPDATE stock_lots SET reserved_quantity = reserved_quantity + a.q, updated_at = datetime('now')
           FROM (${agg}) a WHERE stock_lots.id = a.sid`
        )
        .bind(linesJson),
    ]);
    const created = results[1].results ?? [];
    return created.length === 1 && !Array.isArray(body.lines) ? created[0] : { reference, lines: created, ...created[0] };
  } catch (error) {
    if (isAbort(error)) throw new HttpError(409, "Stok telah berubah. Muat semula dan cuba lagi.");
    throw error;
  }
}

// Dispatches (deducts) or cancels (releases) pending outgoing lines, all or
// nothing.
async function finishOutgoingLines(env, ids, nextStatus, user) {
  if (!ids.length) throw new HttpError(400, "Tiada baris dipilih.");
  if (ids.length > 200) throw new HttpError(400, "Terlalu banyak baris.");
  const idsJson = JSON.stringify(ids);
  const dispatch = nextStatus === "COMPLETED";
  const pending = `SELECT * FROM stock_movements WHERE id IN (SELECT value FROM json_each(?))`;

  const { results: rows } = await env.DB.prepare(pending).bind(idsJson).all();
  if (rows.length !== ids.length) throw new HttpError(404, "Rekod pergerakan tidak dijumpai.");
  if (rows.some((m) => m.movement_type !== "OUTGOING" || m.status !== "PENDING")) {
    throw new HttpError(409, "Hanya pesanan keluar yang masih pending boleh dikemas kini.");
  }

  const agg = `SELECT stock_id AS sid, SUM(quantity) AS q FROM stock_movements
    WHERE id IN (SELECT value FROM json_each(?)) GROUP BY stock_id`;
  try {
    const results = await env.DB.batch([
      env.DB
        .prepare(
          abortUnless(`(SELECT COUNT(*) FROM stock_movements WHERE id IN (SELECT value FROM json_each(?))
              AND movement_type = 'OUTGOING' AND status = 'PENDING') = ?
            AND NOT EXISTS (SELECT 1 FROM (${agg}) a LEFT JOIN stock_lots l ON l.id = a.sid
              WHERE l.id IS NULL OR (? AND l.quantity < a.q))`)
        )
        .bind(idsJson, ids.length, idsJson, dispatch ? 1 : 0),
      env.DB
        .prepare(
          `UPDATE stock_lots SET
             quantity = quantity - (CASE WHEN ? THEN a.q ELSE 0 END),
             reserved_quantity = MAX(reserved_quantity - a.q, 0),
             updated_at = datetime('now')
           FROM (${agg}) a WHERE stock_lots.id = a.sid`
        )
        .bind(dispatch ? 1 : 0, idsJson),
      env.DB
        .prepare(
          `UPDATE stock_movements SET
             status = ?, quantity_change = CASE WHEN ? THEN -quantity ELSE 0 END,
             completed_at = datetime('now'), completed_by = ?
           WHERE id IN (SELECT value FROM json_each(?)) AND status = 'PENDING'
           RETURNING *`
        )
        .bind(nextStatus, dispatch ? 1 : 0, user?.name ?? null, idsJson),
    ]);
    return results[2].results ?? [];
  } catch (error) {
    if (isAbort(error)) {
      throw new HttpError(409, "Stok tidak mencukupi untuk dihantar, atau pesanan telah dikemas kini.");
    }
    throw error;
  }
}

export async function dispatchOutgoing(env, id, user) {
  return (await finishOutgoingLines(env, [id], "COMPLETED", user))[0];
}

export async function cancelOutgoing(env, id, user) {
  return (await finishOutgoingLines(env, [id], "CANCELLED", user))[0];
}

// Body: { ids: [...] } — dispatches or cancels several lines at once.
export async function finishOutgoingBatch(env, request, user, action) {
  const body = await readJson(request);
  const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(Number))].filter(
    (n) => Number.isInteger(n) && n > 0
  );
  return finishOutgoingLines(env, ids, action === "dispatch" ? "COMPLETED" : "CANCELLED", user);
}

// Same department: moves the whole lot to a new location.
// Another department: moves `quantity` of the lot into the same lot number
// there, creating that lot if needed.
export async function createTransfer(env, request, user) {
  const body = await readJson(request);
  const id = positiveId(body.stock_id, "Sila pilih lot stok.");
  const lot = await getLot(env, id);
  const toWarehouse = body.to_warehouse ? await requireWarehouse(env, body.to_warehouse) : lot.warehouse;
  const toLocation = text(body.to_location);
  const common = {
    created_by: user?.name,
    movement_type: "TRANSFER",
    stock_id: id,
    from_location: lot.location,
    to_location: toLocation,
    to_warehouse: toWarehouse,
    reference: text(body.reference),
    notes: text(body.notes),
  };

  if (toWarehouse === lot.warehouse) {
    if (!toLocation) throw new HttpError(400, "Sila isi lokasi baharu.");
    if ((lot.location ?? "") === toLocation) {
      throw new HttpError(400, "Lokasi baharu sama dengan lokasi semasa.");
    }
    return applyMovement(env, {
      fields: { ...common, quantity: Number(lot.quantity), to_stock_id: id },
      condition: "IFNULL(l.location, '') = ?",
      conditionParams: [lot.location ?? ""],
      updates: [{ lotId: id, set: "location = ?", params: [toLocation] }],
      failure: new HttpError(409, "Lokasi lot telah berubah. Muat semula dan cuba lagi."),
    });
  }

  const quantity = positiveQuantity(body.quantity);
  const available = Number(lot.quantity) - Number(lot.reserved_quantity);
  if (quantity > available) {
    throw new HttpError(409, `Kuantiti melebihi stok tersedia (${available} ${lot.unit}).`);
  }

  // Create the destination lot up front so its id can be referenced.
  const dest = await env.DB
    .prepare(
      `INSERT INTO stock_lots (item_id, warehouse, lot_no, expiry_date, location)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (item_id, warehouse, lot_no) DO UPDATE SET updated_at = updated_at
       RETURNING id, location`
    )
    .bind(lot.item_id, toWarehouse, lot.lot_no, lot.expiry_date, toLocation)
    .first();

  return applyMovement(env, {
    fields: { ...common, quantity, to_stock_id: dest.id, to_location: toLocation ?? dest.location },
    condition: "l.quantity - l.reserved_quantity >= ?",
    conditionParams: [quantity],
    updates: [
      { lotId: id, set: "quantity = quantity - ?", params: [quantity] },
      {
        lotId: dest.id,
        set: "quantity = quantity + ?, location = COALESCE(?, location), expiry_date = COALESCE(expiry_date, ?)",
        params: [quantity, toLocation, lot.expiry_date],
      },
    ],
    failure: new HttpError(409, `Kuantiti melebihi stok tersedia (${available} ${lot.unit}).`),
  });
}

export async function createScrap(env, request, user) {
  const body = await readJson(request);
  const id = positiveId(body.stock_id, "Sila pilih lot stok.");
  const quantity = positiveQuantity(body.quantity);
  const type = String(body.type || "").toUpperCase();
  if (type !== "SCRAP" && type !== "DEFECT") {
    throw new HttpError(400, "Jenis mesti SCRAP atau DEFECT.");
  }
  const reason = text(body.reason);
  if (!reason) throw new HttpError(400, "Sila nyatakan sebab.");

  const lot = await getLot(env, id);
  const available = Number(lot.quantity) - Number(lot.reserved_quantity);

  return applyMovement(env, {
    fields: {
      created_by: user?.name,
      movement_type: type,
      stock_id: id,
      quantity,
      quantity_change: -quantity,
      from_location: lot.location,
      reason,
      reference: text(body.reference),
      notes: text(body.notes),
    },
    condition: "l.quantity - l.reserved_quantity >= ?",
    conditionParams: [quantity],
    updates: [{ lotId: id, set: "quantity = quantity - ?", params: [quantity] }],
    failure: new HttpError(409, `Kuantiti melebihi stok tersedia (${available} ${lot.unit}).`),
  });
}

// ---------------------------------------------------------------------------
// Editing and deleting recorded movements (admin only).

const EDITABLE_TYPES = ["INCOMING", "OUTGOING", "SCRAP", "DEFECT"];

// How a movement affects its lot: on-hand quantity and reserved quantity per
// unit of movement quantity.
function effectOf(movement) {
  const type = movement.movement_type;
  if (type === "INCOMING") return { onHand: 1, reserved: 0 };
  if (type === "SCRAP" || type === "DEFECT") return { onHand: -1, reserved: 0 };
  if (type === "OUTGOING") {
    if (movement.status === "PENDING") return { onHand: 0, reserved: 1 };
    if (movement.status === "COMPLETED") return { onHand: -1, reserved: 0 };
  }
  return { onHand: 0, reserved: 0 };
}

async function getEditableMovement(env, id) {
  const movement = await env.DB.prepare("SELECT * FROM stock_movements WHERE id = ?").bind(id).first();
  if (!movement) throw new HttpError(404, "Rekod pergerakan tidak dijumpai.");
  if (!EDITABLE_TYPES.includes(movement.movement_type)) {
    throw new HttpError(400, "Hanya rekod Incoming, Outgoing, Scrap dan Defect boleh diubah atau dipadam.");
  }
  return movement;
}

// Applies a change of `onHand` / `reserved` to the lot inside a batch, aborting
// (and rolling back) if the lot would go negative or below its reservations.
function lotChange(env, lotId, onHand, reserved) {
  return [
    env.DB
      .prepare(
        abortUnless(`EXISTS (SELECT 1 FROM stock_lots WHERE id = ?
          AND quantity + ? >= 0 AND reserved_quantity + ? >= -0.000001
          AND quantity + ? >= reserved_quantity + ? - 0.000001)`)
      )
      .bind(lotId, onHand, reserved, onHand, reserved),
    env.DB
      .prepare(
        `UPDATE stock_lots SET quantity = quantity + ?, reserved_quantity = MAX(reserved_quantity + ?, 0),
           updated_at = datetime('now') WHERE id = ?`
      )
      .bind(onHand, reserved, lotId),
  ];
}

async function lotOrFail(env, movement) {
  if (movement.stock_id == null) throw new HttpError(409, "Lot untuk rekod ini sudah dipadam.");
  const lot = await env.DB.prepare(`${LOT_SELECT_FOR_CHECK} WHERE l.id = ?`).bind(movement.stock_id).first();
  if (!lot) throw new HttpError(409, "Lot untuk rekod ini sudah dipadam, jadi rekod ini tidak boleh diubah.");
  return lot;
}

function stockError(lot) {
  const available = Number(lot.quantity) - Number(lot.reserved_quantity);
  return new HttpError(
    409,
    `Tidak cukup stok untuk perubahan ini (${lot.item_code}${lot.lot_no ? ` lot ${lot.lot_no}` : ""}: ` +
      `on hand ${Number(lot.quantity)}, tersedia ${available} ${lot.unit}).`
  );
}

// Body: { quantity?, party?, reference?, reason?, notes?, type? (SCRAP|DEFECT) }
export async function updateMovement(env, request, id, user) {
  const body = await readJson(request);
  const movement = await getEditableMovement(env, id);
  const oldQ = Number(movement.quantity);
  const newQ = body.quantity === undefined ? oldQ : positiveQuantity(body.quantity);
  if (movement.status === "CANCELLED" && newQ !== oldQ) {
    throw new HttpError(409, "Kuantiti pesanan yang dibatalkan tidak boleh diubah.");
  }

  let type = movement.movement_type;
  if ((type === "SCRAP" || type === "DEFECT") && body.type !== undefined) {
    const next = String(body.type).toUpperCase();
    if (next !== "SCRAP" && next !== "DEFECT") throw new HttpError(400, "Jenis mesti SCRAP atau DEFECT.");
    type = next;
  }
  const field = (name) => (body[name] === undefined ? movement[name] : text(body[name]));
  const party = field("party");
  const reason = field("reason");
  if (movement.movement_type === "OUTGOING" && !party) throw new HttpError(400, "Sila isi pelanggan / destinasi.");
  if ((type === "SCRAP" || type === "DEFECT") && !reason) throw new HttpError(400, "Sila nyatakan sebab.");

  const effect = effectOf(movement);
  const delta = newQ - oldQ;
  const statements = [];
  if (delta !== 0) {
    const lot = await lotOrFail(env, movement);
    statements.push(...lotChange(env, lot.id, effect.onHand * delta, effect.reserved * delta));
    statements.lotForError = lot;
  }
  const quantityChange = effect.onHand * newQ;
  statements.push(
    env.DB
      .prepare(
        `UPDATE stock_movements SET movement_type = ?, quantity = ?, quantity_change = ?, party = ?, reference = ?,
           reason = ?, notes = ?, updated_by = ?, updated_at = datetime('now')
         WHERE id = ? AND quantity = ? AND status = ?
         RETURNING *`
      )
      .bind(type, newQ, quantityChange, party, field("reference"), reason, field("notes"), user.name, id, oldQ, movement.status)
  );

  try {
    const results = await env.DB.batch(statements);
    const updated = results.at(-1).results?.[0];
    if (!updated) throw new HttpError(409, "Rekod ini telah berubah. Muat semula dan cuba lagi.");
    return updated;
  } catch (error) {
    if (isAbort(error)) throw stockError(statements.lotForError);
    throw error;
  }
}

// Deletes a record and reverses its effect on stock. A short audit entry is
// kept in Movement History.
export async function deleteMovement(env, id, user) {
  const movement = await getEditableMovement(env, id);
  const effect = effectOf(movement);
  const q = Number(movement.quantity);
  const statements = [];
  let lot = null;
  if (effect.onHand || effect.reserved) {
    lot = await lotOrFail(env, movement);
    statements.push(...lotChange(env, lot.id, -effect.onHand * q, -effect.reserved * q));
  }
  const label = { INCOMING: "Incoming", OUTGOING: "Outgoing", SCRAP: "Scrap", DEFECT: "Defect" }[movement.movement_type];
  const status = movement.movement_type === "OUTGOING" ? { PENDING: " (pending)", COMPLETED: " (dispatched)", CANCELLED: " (cancelled)" }[movement.status] : "";
  statements.push(
    env.DB
      .prepare(
        `INSERT INTO stock_movements
           (movement_type, status, stock_id, item_code, item_name, unit, quantity, quantity_change,
            reference, party, notes, completed_at, created_by, completed_by, warehouse, lot_no, expiry_date)
         SELECT 'ADJUSTMENT', 'COMPLETED', stock_id, item_code, item_name, unit, 0, 0,
           reference, party, ?, datetime('now'), ?, ?, warehouse, lot_no, expiry_date
         FROM stock_movements WHERE id = ?`
      )
      .bind(
        `Record deleted: ${label}${status} ${q} ${movement.unit ?? ""} (record #${id}, by ${movement.created_by ?? "unknown"})`.replace(/\s+/g, " "),
        user.name,
        user.name,
        id
      ),
    env.DB.prepare("DELETE FROM stock_movements WHERE id = ? AND quantity = ? AND status = ?").bind(id, q, movement.status)
  );

  try {
    await env.DB.batch(statements);
    return { id, deleted: true };
  } catch (error) {
    if (isAbort(error)) throw stockError(lot);
    throw error;
  }
}
