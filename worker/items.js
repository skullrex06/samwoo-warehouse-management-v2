// Item master (code, name, unit, minimum stock) and stock lots
// (item × department × lot number, with expiry date, location and quantity).

import { HttpError, LOT_SELECT, dateOrNull, getLot, readJson, requireWarehouse, text } from "./db.js";
import { hasPendingOutgoing, logAdjustment } from "./movements.js";

function cleanNumber(value, fallback, label) {
  if (value == null || value === "") return fallback;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new HttpError(400, `${label} mesti nombor 0 atau lebih.`);
  return number;
}

function readItemFields(body) {
  const item = {
    item_code: text(body.item_code),
    item_name: text(body.item_name),
    description: text(body.description),
    unit: text(body.unit),
    min_stock: cleanNumber(body.min_stock, 0, "min_stock"),
  };
  if (!item.item_code || !item.item_name || !item.unit) {
    throw new HttpError(400, "item_code, item_name dan unit adalah wajib.");
  }
  return item;
}

export async function listWarehouses(env) {
  const { results } = await env.DB
    .prepare("SELECT code, name FROM warehouses WHERE active = 1 ORDER BY sort, name")
    .all();
  return results;
}

// One row per stock lot, with its item's details. Items with no lots are
// included once (id null) so they can still be received.
export async function listStock(env) {
  const [lots, emptyItems] = await env.DB.batch([
    env.DB.prepare(`${LOT_SELECT} ORDER BY i.item_code, l.expiry_date IS NULL, l.expiry_date, l.warehouse, l.lot_no LIMIT 5000`),
    env.DB.prepare(
      `SELECT NULL AS id, i.id AS item_id, NULL AS warehouse, '' AS lot_no, NULL AS expiry_date,
         NULL AS location, 0 AS quantity, 0 AS reserved_quantity, i.created_at, i.updated_at,
         i.item_code, i.item_name, i.description, i.unit, i.min_stock
       FROM items i WHERE NOT EXISTS (SELECT 1 FROM stock_lots l WHERE l.item_id = i.id)
       ORDER BY i.item_code`
    ),
  ]);
  return [...lots.results, ...emptyItems.results];
}

async function ensureUniqueCode(env, code, exceptId = 0) {
  const existing = await env.DB
    .prepare("SELECT id FROM items WHERE item_code = ? AND id != ?")
    .bind(code, exceptId)
    .first();
  if (existing) throw new HttpError(409, `Item code ${code} sudah wujud.`);
}

// Creates an item, optionally with an opening stock lot.
export async function createItem(env, request, user) {
  const body = await readJson(request);
  const item = readItemFields(body);
  await ensureUniqueCode(env, item.item_code);

  const opening = body.opening ?? null;
  let lot = null;
  if (opening) {
    lot = {
      warehouse: await requireWarehouse(env, opening.warehouse),
      lot_no: text(opening.lot_no) ?? "",
      expiry_date: dateOrNull(opening.expiry_date),
      location: text(opening.location),
      quantity: cleanNumber(opening.quantity, 0, "Kuantiti"),
    };
  }

  const created = await env.DB
    .prepare(
      `INSERT INTO items (item_code, item_name, description, unit, min_stock)
       VALUES (?, ?, ?, ?, ?) RETURNING *`
    )
    .bind(item.item_code, item.item_name, item.description, item.unit, item.min_stock)
    .first();

  if (lot) {
    const createdLot = await env.DB
      .prepare(
        `INSERT INTO stock_lots (item_id, warehouse, lot_no, expiry_date, location, quantity)
         VALUES (?, ?, ?, ?, ?, ?) RETURNING id`
      )
      .bind(created.id, lot.warehouse, lot.lot_no, lot.expiry_date, lot.location, lot.quantity)
      .first();
    await logAdjustment(env, createdLot.id, lot.quantity, "Stok permulaan", user.name);
  }
  return created;
}

export async function updateItem(env, request, id) {
  const body = await readJson(request);
  const item = readItemFields(body);
  const current = await env.DB.prepare("SELECT id FROM items WHERE id = ?").bind(id).first();
  if (!current) throw new HttpError(404, "Item tidak dijumpai.");
  await ensureUniqueCode(env, item.item_code, id);

  return env.DB
    .prepare(
      `UPDATE items SET item_code = ?, item_name = ?, description = ?, unit = ?, min_stock = ?,
         updated_at = datetime('now')
       WHERE id = ? RETURNING *`
    )
    .bind(item.item_code, item.item_name, item.description, item.unit, item.min_stock, id)
    .first();
}

// Deletes an item and all its lots. Remaining quantity is logged as a
// negative adjustment so history balances.
export async function deleteItem(env, id, user) {
  const item = await env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(id).first();
  if (!item) throw new HttpError(404, "Item tidak dijumpai.");
  const { results: lots } = await env.DB.prepare("SELECT id FROM stock_lots WHERE item_id = ?").bind(id).all();
  if (await hasPendingOutgoing(env, lots.map((l) => l.id))) {
    throw new HttpError(409, "Item ini ada pesanan keluar yang masih pending. Hantar atau batalkan dahulu.");
  }

  await env.DB.batch([
    env.DB
      .prepare(
        `INSERT INTO stock_movements
           (movement_type, status, stock_id, item_code, item_name, unit, quantity, quantity_change,
            from_location, notes, completed_at, created_by, completed_by, warehouse, lot_no, expiry_date)
         SELECT 'ADJUSTMENT', 'COMPLETED', l.id, i.item_code, i.item_name, i.unit, l.quantity, -l.quantity,
           l.location, 'Item dipadam', datetime('now'), ?, ?, l.warehouse, NULLIF(l.lot_no, ''), l.expiry_date
         FROM stock_lots l JOIN items i ON i.id = l.item_id
         WHERE l.item_id = ? AND l.quantity > 0`
      )
      .bind(user.name, user.name, id),
    env.DB.prepare("DELETE FROM stock_lots WHERE item_id = ?").bind(id),
    env.DB.prepare("DELETE FROM items WHERE id = ?").bind(id),
  ]);
  return { id };
}

// Edits a lot: lot number, expiry, location and on-hand quantity. Quantity
// changes are logged as adjustments; reserved quantity is never edited here.
export async function updateLot(env, request, id, user) {
  const body = await readJson(request);
  const lot = await getLot(env, id);

  const lotNo = body.lot_no !== undefined ? text(body.lot_no) ?? "" : lot.lot_no;
  const expiry = body.expiry_date !== undefined ? dateOrNull(body.expiry_date) : lot.expiry_date;
  const location = body.location !== undefined ? text(body.location) : lot.location;
  const quantity = cleanNumber(body.quantity, Number(lot.quantity), "Kuantiti");
  const reserved = Number(lot.reserved_quantity) || 0;
  if (quantity < reserved) {
    throw new HttpError(400, `Quantity tidak boleh kurang daripada kuantiti reserved (${reserved}).`);
  }

  if (lotNo !== lot.lot_no) {
    const clash = await env.DB
      .prepare("SELECT id FROM stock_lots WHERE item_id = ? AND warehouse = ? AND lot_no = ? AND id != ?")
      .bind(lot.item_id, lot.warehouse, lotNo, id)
      .first();
    if (clash) throw new HttpError(409, `Lot ${lotNo || "(tiada lot)"} sudah wujud untuk item ini di department yang sama.`);
  }

  await env.DB
    .prepare(
      `UPDATE stock_lots SET lot_no = ?, expiry_date = ?, location = ?, quantity = ?, updated_at = datetime('now')
       WHERE id = ?`
    )
    .bind(lotNo, expiry, location, quantity, id)
    .run();

  await logAdjustment(env, id, quantity - Number(lot.quantity), "Pelarasan manual", user.name);
  return getLot(env, id);
}

export async function deleteLot(env, id, user) {
  const lot = await getLot(env, id);
  if (await hasPendingOutgoing(env, id)) {
    throw new HttpError(409, "Lot ini ada pesanan keluar yang masih pending. Hantar atau batalkan dahulu.");
  }
  await logAdjustment(env, id, -Number(lot.quantity), "Lot dipadam", user.name);
  await env.DB.prepare("DELETE FROM stock_lots WHERE id = ?").bind(id).run();
  return { id };
}
