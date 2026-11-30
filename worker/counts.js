// Stock counts (stock-take): snapshot a set of items, record counted
// quantities, then post the differences as stock adjustments.

import { HttpError } from "./movements.js";

export const COUNT_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS stock_counts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    location_filter TEXT,
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','POSTED','CANCELLED')),
    notes TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    closed_by TEXT,
    closed_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS stock_count_lines (
    count_id INTEGER NOT NULL,
    stock_id INTEGER NOT NULL,
    item_code TEXT NOT NULL,
    counted_quantity REAL CHECK (counted_quantity IS NULL OR counted_quantity >= 0),
    system_quantity REAL,
    counted_by TEXT,
    counted_at TEXT,
    PRIMARY KEY (count_id, stock_id)
  )`,
];

async function readJson(request) {
  try {
    return (await request.json()) ?? {};
  } catch {
    throw new HttpError(400, "Body mesti JSON yang sah.");
  }
}

async function getCount(env, id) {
  const count = await env.DB.prepare("SELECT * FROM stock_counts WHERE id = ?").bind(id).first();
  if (!count) throw new HttpError(404, "Kiraan stok tidak dijumpai.");
  return count;
}

function requireOpen(count) {
  if (count.status !== "OPEN") throw new HttpError(409, "Kiraan ini sudah ditutup.");
}

export async function listCounts(env) {
  const { results } = await env.DB
    .prepare(
      `SELECT c.*,
         COUNT(l.stock_id) AS total_lines,
         SUM(CASE WHEN l.counted_quantity IS NOT NULL THEN 1 ELSE 0 END) AS counted_lines
       FROM stock_counts c
       LEFT JOIN stock_count_lines l ON l.count_id = c.id
       GROUP BY c.id
       ORDER BY c.id DESC
       LIMIT 200`
    )
    .all();
  return results;
}

export async function createCount(env, request, user) {
  const body = await readJson(request);
  const location = String(body.location_filter ?? "").trim() || null;
  const name =
    String(body.name ?? "").trim() ||
    `Stock count ${new Date().toISOString().slice(0, 10)}${location ? ` (${location})` : ""}`;
  if (name.length > 100) throw new HttpError(400, "Nama kiraan terlalu panjang.");

  const scope = location ? "WHERE location LIKE ? || '%' COLLATE NOCASE" : "";
  const scopeParams = location ? [location] : [];
  const items = await env.DB
    .prepare(`SELECT COUNT(*) AS count FROM stock ${scope}`)
    .bind(...scopeParams)
    .first();
  if (!Number(items?.count)) {
    throw new HttpError(400, location ? `Tiada item di lokasi bermula "${location}".` : "Tiada item stok untuk dikira.");
  }

  const count = await env.DB
    .prepare(
      `INSERT INTO stock_counts (name, location_filter, notes, created_by)
       VALUES (?, ?, ?, ?) RETURNING *`
    )
    .bind(name, location, String(body.notes ?? "").trim() || null, user.name)
    .first();

  await env.DB
    .prepare(
      `INSERT INTO stock_count_lines (count_id, stock_id, item_code)
       SELECT ?, id, item_code FROM stock ${scope}`
    )
    .bind(count.id, ...scopeParams)
    .run();

  return count;
}

export async function getCountDetail(env, id) {
  const count = await getCount(env, id);
  // Live stock figures while open; the snapshot taken at posting once closed.
  const { results } = await env.DB
    .prepare(
      `SELECT l.stock_id, l.item_code, l.counted_quantity, l.counted_by, l.counted_at,
         l.system_quantity AS posted_system_quantity,
         s.item_name, s.unit, s.location, s.quantity, s.reserved_quantity
       FROM stock_count_lines l
       LEFT JOIN stock s ON s.id = l.stock_id
       WHERE l.count_id = ?
       ORDER BY s.location IS NULL, s.location, l.item_code`
    )
    .bind(id)
    .all();
  return { ...count, lines: results };
}

export async function saveCountLines(env, request, id, user) {
  requireOpen(await getCount(env, id));
  const body = await readJson(request);
  const lines = Array.isArray(body.lines) ? body.lines : [];
  if (!lines.length) return { saved: 0 };
  if (lines.length > 2000) throw new HttpError(400, "Terlalu banyak baris dalam satu simpanan.");

  const clean = lines.map((line) => {
    const stockId = Number(line.stock_id);
    const raw = line.counted_quantity;
    const counted = raw === null || raw === "" || raw === undefined ? null : Number(raw);
    if (!Number.isInteger(stockId) || (counted !== null && (!Number.isFinite(counted) || counted < 0))) {
      throw new HttpError(400, "Kuantiti dikira mesti nombor 0 atau lebih.");
    }
    return { stock_id: stockId, q: counted };
  });

  // One set-based statement (D1 limits queries per request, so no per-line loop).
  await env.DB
    .prepare(
      `UPDATE stock_count_lines SET
         counted_quantity = j.q,
         counted_by = CASE WHEN j.q IS NULL THEN NULL ELSE ? END,
         counted_at = CASE WHEN j.q IS NULL THEN NULL ELSE datetime('now') END
       FROM (
         SELECT json_extract(value, '$.stock_id') AS sid, json_extract(value, '$.q') AS q
         FROM json_each(?)
       ) AS j
       WHERE stock_count_lines.count_id = ? AND stock_count_lines.stock_id = j.sid
         AND stock_count_lines.counted_quantity IS NOT j.q`
    )
    .bind(user.name, JSON.stringify(clean), id)
    .run();

  return { saved: clean.length };
}

export async function postCount(env, id, user) {
  const count = await getCount(env, id);
  requireOpen(count);

  const { results: lines } = await env.DB
    .prepare(
      `SELECT l.stock_id, l.item_code, l.counted_quantity, s.quantity, s.reserved_quantity, s.unit
       FROM stock_count_lines l
       JOIN stock s ON s.id = l.stock_id
       WHERE l.count_id = ? AND l.counted_quantity IS NOT NULL`
    )
    .bind(id)
    .all();

  if (!lines.length) throw new HttpError(400, "Belum ada item yang dikira.");

  const blocked = lines.filter((l) => Number(l.counted_quantity) < Number(l.reserved_quantity));
  if (blocked.length) {
    throw new HttpError(
      409,
      `Kiraan lebih rendah daripada kuantiti reserved untuk: ${blocked
        .map((l) => `${l.item_code} (reserved ${l.reserved_quantity})`)
        .join(", ")}. Hantar atau batalkan pesanan keluar dahulu.`
    );
  }

  const reference = `COUNT-${id}`;
  const countedLine = "SELECT counted_quantity FROM stock_count_lines l WHERE l.count_id = ? AND l.stock_id = stock.id";
  // Set-based statements in one transaction: snapshot, log adjustments, apply.
  const statements = [
    env.DB
      .prepare(
        `UPDATE stock_count_lines
         SET system_quantity = (SELECT quantity FROM stock WHERE stock.id = stock_count_lines.stock_id)
         WHERE count_id = ? AND counted_quantity IS NOT NULL`
      )
      .bind(id),
    env.DB
      .prepare(
        `INSERT INTO stock_movements
           (movement_type, status, stock_id, item_code, item_name, unit, quantity, quantity_change,
            from_location, reference, reason, notes, completed_at, created_by, completed_by)
         SELECT 'ADJUSTMENT', 'COMPLETED', s.id, s.item_code, s.item_name, s.unit,
           ABS(l.counted_quantity - s.quantity), l.counted_quantity - s.quantity,
           s.location, ?, 'Stock count', ?, datetime('now'), ?, ?
         FROM stock_count_lines l
         JOIN stock s ON s.id = l.stock_id
         WHERE l.count_id = ? AND l.counted_quantity IS NOT NULL
           AND s.quantity != l.counted_quantity AND s.reserved_quantity <= l.counted_quantity`
      )
      .bind(reference, count.name, user.name, user.name, id),
    env.DB
      .prepare(
        `UPDATE stock SET quantity = (${countedLine})
         WHERE id IN (SELECT stock_id FROM stock_count_lines WHERE count_id = ? AND counted_quantity IS NOT NULL)
           AND quantity != (${countedLine})
           AND reserved_quantity <= (${countedLine})`
      )
      .bind(id, id, id, id),
    env.DB
      .prepare(
        `UPDATE stock_counts SET status = 'POSTED', closed_by = ?, closed_at = datetime('now')
         WHERE id = ? AND status = 'OPEN'`
      )
      .bind(user.name, id),
  ];

  await env.DB.batch(statements);
  const adjusted = lines.filter((l) => Number(l.counted_quantity) !== Number(l.quantity)).length;
  return { ...(await getCount(env, id)), adjusted, counted: lines.length };
}

export async function cancelCount(env, id, user) {
  requireOpen(await getCount(env, id));
  return env.DB
    .prepare(
      `UPDATE stock_counts SET status = 'CANCELLED', closed_by = ?, closed_at = datetime('now')
       WHERE id = ? AND status = 'OPEN' RETURNING *`
    )
    .bind(user.name, id)
    .first();
}
