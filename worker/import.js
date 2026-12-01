// Bulk import of items and stock lots (admin only).
//
// Each row: item_code, item_name, unit, description, min_stock, warehouse,
// lot_no, expiry_date, location, quantity. Missing items are created
// (existing item details are left untouched); lots are created as needed and
// quantities are added, each logged as an ADJUSTMENT. Everything runs as one
// transaction with a fixed number of set-based statements.

import { HttpError, dateOrNull, readJson, text } from "./db.js";

const MAX_ROWS = 1000;

// mode "import": admin bulk import (creates missing items, logs ADJUSTMENT).
// mode "receive": goods receipt of several lines (e.g. from a scanned supplier
// DO) for existing items only, logged as INCOMING with supplier & reference.
export async function importStock(env, request, user, { dryRun = false, mode = "import" } = {}) {
  const receiving = mode === "receive";
  const body = await readJson(request);
  const input = Array.isArray(body.rows) ? body.rows : [];
  if (!input.length) throw new HttpError(400, "Tiada baris untuk diimport.");
  if (input.length > MAX_ROWS) throw new HttpError(400, `Maksimum ${MAX_ROWS} baris setiap import.`);

  const { results: warehouseRows } = await env.DB.prepare("SELECT code, name FROM warehouses WHERE active = 1").all();
  const warehouseByKey = new Map();
  for (const w of warehouseRows) {
    warehouseByKey.set(w.code.toUpperCase(), w.code);
    warehouseByKey.set(w.name.toUpperCase(), w.code);
  }

  const errors = [];
  const rows = input.map((raw, index) => {
    const line = index + 1;
    const fail = (message) => errors.push({ row: line, error: message });
    const row = {
      line,
      code: text(raw.item_code),
      name: text(raw.item_name),
      unit: text(raw.unit),
      description: text(raw.description),
      min_stock: 0,
      warehouse: null,
      lot_no: text(raw.lot_no) ?? "",
      expiry_date: null,
      location: text(raw.location),
      quantity: 0,
    };
    if (!row.code) fail("Item code kosong.");
    if (row.lot_no.length > 60) fail("No. lot terlalu panjang.");

    const min = raw.min_stock;
    if (min !== undefined && min !== null && String(min).trim() !== "") {
      row.min_stock = Number(min);
      if (!Number.isFinite(row.min_stock) || row.min_stock < 0) fail("Min stock mesti nombor 0 atau lebih.");
    }
    const qty = raw.quantity;
    if (qty !== undefined && qty !== null && String(qty).trim() !== "") {
      row.quantity = Number(qty);
      if (!Number.isFinite(row.quantity) || row.quantity < 0) fail("Kuantiti mesti nombor 0 atau lebih.");
    }
    const whKey = text(raw.warehouse)?.toUpperCase();
    if (whKey) {
      row.warehouse = warehouseByKey.get(whKey) ?? null;
      if (!row.warehouse) fail(`Department "${raw.warehouse}" tidak dikenali.`);
    }
    try {
      row.expiry_date = dateOrNull(raw.expiry_date);
    } catch (error) {
      fail(error.message);
    }
    if (receiving && !(row.quantity > 0)) fail("Kuantiti mesti lebih daripada 0.");
    if (receiving && !row.warehouse) fail("Sila pilih department.");
    const hasLot = row.warehouse || row.lot_no || row.expiry_date || row.location || row.quantity > 0;
    if (hasLot && !row.warehouse) fail("Department diperlukan untuk stok / lot.");
    return row;
  });

  // "Replace all": the file becomes the whole inventory. Existing items, lots,
  // movement history and counts are deleted in the same transaction, so the
  // file is validated as if the database were empty.
  const replacing = !receiving && body.replace === true;

  // Existing items and lots referenced by the file.
  const codes = replacing ? [] : [...new Set(rows.filter((r) => r.code).map((r) => r.code.toUpperCase()))];
  const { results: existingItems } = await env.DB
    .prepare("SELECT id, item_code, unit FROM items WHERE UPPER(item_code) IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(codes))
    .all();
  const itemByCode = new Map(existingItems.map((i) => [i.item_code.toUpperCase(), i]));
  const { results: existingLots } = await env.DB
    .prepare(
      `SELECT l.id, UPPER(i.item_code) AS code, l.warehouse, l.lot_no, l.expiry_date, l.quantity
       FROM stock_lots l JOIN items i ON i.id = l.item_id
       WHERE UPPER(i.item_code) IN (SELECT value FROM json_each(?))`
    )
    .bind(JSON.stringify(codes))
    .all();
  const lotByKey = new Map(existingLots.map((l) => [`${l.code}|${l.warehouse}|${l.lot_no}`, l]));

  // Per-row checks that need the database, plus consistency within the file.
  const newItemFirstRow = new Map();
  const fileExpiry = new Map();
  for (const row of rows) {
    if (!row.code) continue;
    const key = row.code.toUpperCase();
    const fail = (message) => errors.push({ row: row.line, error: message });
    const existing = itemByCode.get(key);
    row.item_status = existing ? "existing" : newItemFirstRow.has(key) ? "new (repeat)" : "new";
    if (!existing && receiving) {
      fail(`Item ${row.code} tidak wujud. Tambah item dahulu.`);
    } else if (!existing) {
      if (!newItemFirstRow.has(key)) {
        newItemFirstRow.set(key, row);
        if (!row.name) fail("Item baharu memerlukan nama item.");
        if (!row.unit) fail("Item baharu memerlukan unit.");
      }
    } else if (row.unit && existing.unit.toUpperCase() !== row.unit.toUpperCase()) {
      fail(
        `Item ${existing.item_code} sudah wujud dengan unit "${existing.unit}", tetapi fail guna "${row.unit}". ` +
          `Betulkan unit item (Stock → Edit item) atau unit dalam fail.`
      );
    }
    if (!row.warehouse) {
      row.lot_status = "none";
      continue;
    }
    const lotKey = `${key}|${row.warehouse}|${row.lot_no}`;
    const lot = lotByKey.get(lotKey);
    row.lot_status = lot ? "existing" : "new";
    const knownExpiry = lot?.expiry_date ?? fileExpiry.get(lotKey) ?? null;
    if (row.expiry_date && knownExpiry && knownExpiry !== row.expiry_date) {
      fail(`Lot ${row.lot_no || "(tiada lot)"} sudah ada tarikh luput ${knownExpiry}.`);
    }
    if (row.expiry_date && !fileExpiry.has(lotKey)) fileExpiry.set(lotKey, row.expiry_date);
  }

  const summary = {
    rows: rows.length,
    new_items: newItemFirstRow.size,
    new_lots: new Set(rows.filter((r) => r.lot_status === "new").map((r) => `${r.code.toUpperCase()}|${r.warehouse}|${r.lot_no}`)).size,
    quantity_rows: rows.filter((r) => r.quantity > 0).length,
  };
  if (replacing) {
    const counts = await env.DB
      .prepare(
        `SELECT (SELECT COUNT(*) FROM items) AS items, (SELECT COUNT(*) FROM stock_lots) AS lots,
           (SELECT COUNT(*) FROM stock_movements) AS movements, (SELECT COUNT(*) FROM stock_counts) AS counts,
           (SELECT COUNT(*) FROM stock_movements WHERE movement_type = 'OUTGOING' AND status = 'PENDING') AS pending`
      )
      .first();
    summary.replace = counts;
  }
  const preview = rows.map((r) => ({
    row: r.line,
    item_code: r.code,
    item_status: r.item_status ?? null,
    warehouse: r.warehouse,
    lot_no: r.lot_no,
    lot_status: r.lot_status ?? null,
    quantity: r.quantity,
  }));

  if (errors.length || dryRun) {
    return { ok: errors.length === 0, errors, summary, preview, imported: false };
  }

  const reference = receiving
    ? text(body.reference)
    : `IMPORT-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
  const movementType = receiving ? "INCOMING" : "ADJUSTMENT";
  const party = receiving ? text(body.party) : null;
  const notes = receiving ? text(body.notes) : "Import";
  const newItems = [...newItemFirstRow.values()].map((r) => ({
    code: r.code,
    name: r.name,
    unit: r.unit,
    description: r.description,
    min_stock: r.min_stock,
  }));
  // Aggregate quantities per lot (the same lot may appear on several rows).
  const lotMap = new Map();
  for (const r of rows) {
    if (!r.warehouse) continue;
    const key = `${r.code.toUpperCase()}|${r.warehouse}|${r.lot_no}`;
    const entry = lotMap.get(key) ?? {
      code: r.code.toUpperCase(),
      warehouse: r.warehouse,
      lot_no: r.lot_no,
      expiry_date: null,
      location: null,
      quantity: 0,
    };
    entry.expiry_date = entry.expiry_date ?? r.expiry_date;
    entry.location = entry.location ?? r.location;
    entry.quantity += r.quantity;
    lotMap.set(key, entry);
  }
  const lots = [...lotMap.values()];
  const lotsJson = JSON.stringify(lots);
  const lotsSource = `
    SELECT json_extract(value, '$.code') AS code, json_extract(value, '$.warehouse') AS warehouse,
      json_extract(value, '$.lot_no') AS lot_no, json_extract(value, '$.expiry_date') AS expiry_date,
      json_extract(value, '$.location') AS location, json_extract(value, '$.quantity') AS quantity
    FROM json_each(?)`;

  const wipe = replacing
    ? [
        "DELETE FROM stock_count_lines",
        "DELETE FROM stock_counts",
        "DELETE FROM stock_movements",
        "DELETE FROM stock_lots",
        "DELETE FROM items",
        "DROP TABLE IF EXISTS stock_legacy",
      ].map((sql) => env.DB.prepare(sql))
    : [];
  await env.DB.batch([
    ...wipe,
    env.DB
      .prepare(
        `INSERT OR IGNORE INTO items (item_code, item_name, unit, description, min_stock)
         SELECT json_extract(value, '$.code'), json_extract(value, '$.name'), json_extract(value, '$.unit'),
           json_extract(value, '$.description'), json_extract(value, '$.min_stock')
         FROM json_each(?)`
      )
      .bind(JSON.stringify(newItems)),
    env.DB
      .prepare(
        `INSERT OR IGNORE INTO stock_lots (item_id, warehouse, lot_no, expiry_date, location, quantity)
         SELECT i.id, j.warehouse, j.lot_no, j.expiry_date, j.location, 0
         FROM (${lotsSource}) j JOIN items i ON UPPER(i.item_code) = j.code`
      )
      .bind(lotsJson),
    // Fill in expiry / location where the lot had none.
    env.DB
      .prepare(
        `UPDATE stock_lots SET
           expiry_date = COALESCE(stock_lots.expiry_date, j.expiry_date),
           location = COALESCE(stock_lots.location, j.location)
         FROM (${lotsSource}) j JOIN items i ON UPPER(i.item_code) = j.code
         WHERE stock_lots.item_id = i.id AND stock_lots.warehouse = j.warehouse AND stock_lots.lot_no = j.lot_no`
      )
      .bind(lotsJson),
    env.DB
      .prepare(
        `INSERT INTO stock_movements
           (movement_type, status, stock_id, item_code, item_name, unit, quantity, quantity_change,
            to_location, reference, party, notes, completed_at, created_by, completed_by, warehouse, lot_no, expiry_date)
         SELECT ?, 'COMPLETED', l.id, i.item_code, i.item_name, i.unit, j.quantity, j.quantity,
           l.location, ?, ?, ?, datetime('now'), ?, ?, l.warehouse, NULLIF(l.lot_no, ''), l.expiry_date
         FROM (${lotsSource}) j
         JOIN items i ON UPPER(i.item_code) = j.code
         JOIN stock_lots l ON l.item_id = i.id AND l.warehouse = j.warehouse AND l.lot_no = j.lot_no
         WHERE j.quantity > 0`
      )
      .bind(movementType, reference, party, notes, user.name, user.name, lotsJson),
    env.DB
      .prepare(
        `UPDATE stock_lots SET quantity = stock_lots.quantity + j.quantity, updated_at = datetime('now')
         FROM (${lotsSource}) j JOIN items i ON UPPER(i.item_code) = j.code
         WHERE stock_lots.item_id = i.id AND stock_lots.warehouse = j.warehouse
           AND stock_lots.lot_no = j.lot_no AND j.quantity > 0`
      )
      .bind(lotsJson),
  ]);

  return { ok: true, errors: [], summary, preview, imported: true, reference };
}
