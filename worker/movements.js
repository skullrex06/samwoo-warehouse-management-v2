// Stock movements: incoming, outgoing (pending -> dispatched / cancelled),
// transfers, scrap & defect, and stock adjustments.
//
// Every change to stock quantity is recorded in stock_movements so the
// Movement History page shows a complete audit trail.

export const MOVEMENT_TYPES = [
  "INCOMING",
  "OUTGOING",
  "TRANSFER",
  "SCRAP",
  "DEFECT",
  "ADJUSTMENT",
];

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS stock (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_code TEXT NOT NULL UNIQUE,
    item_name TEXT NOT NULL,
    description TEXT,
    unit TEXT NOT NULL,
    quantity REAL NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    reserved_quantity REAL NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
    min_stock REAL NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
    location TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS stock_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    movement_type TEXT NOT NULL CHECK (movement_type IN ('INCOMING','OUTGOING','TRANSFER','SCRAP','DEFECT','ADJUSTMENT')),
    status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('PENDING','COMPLETED','CANCELLED')),
    stock_id INTEGER,
    item_code TEXT NOT NULL,
    item_name TEXT NOT NULL,
    unit TEXT,
    quantity REAL NOT NULL CHECK (quantity >= 0),
    quantity_change REAL NOT NULL DEFAULT 0,
    from_location TEXT,
    to_location TEXT,
    reference TEXT,
    party TEXT,
    reason TEXT,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    completed_at TEXT,
    request_id TEXT,
    created_by TEXT,
    completed_by TEXT
  )`,
  "CREATE INDEX IF NOT EXISTS idx_movements_type ON stock_movements (movement_type, status)",
  "CREATE INDEX IF NOT EXISTS idx_movements_stock ON stock_movements (stock_id)",
  "CREATE INDEX IF NOT EXISTS idx_movements_created ON stock_movements (created_at)",
  "CREATE INDEX IF NOT EXISTS idx_movements_request ON stock_movements (request_id)",
];

let schemaReady = null;

// Columns added after stock_movements was first deployed.
const LATER_COLUMNS = ["created_by TEXT", "completed_by TEXT"];

async function migrate(env, extraSchema) {
  await env.DB.batch([...SCHEMA, ...extraSchema].map((sql) => env.DB.prepare(sql)));
  const { results } = await env.DB.prepare("PRAGMA table_info(stock_movements)").all();
  const existing = new Set(results.map((row) => row.name));
  for (const column of LATER_COLUMNS) {
    if (!existing.has(column.split(" ")[0])) {
      await env.DB.prepare(`ALTER TABLE stock_movements ADD COLUMN ${column}`).run();
    }
  }
}

// Workers Builds deploys code but does not apply D1 migrations, so make sure
// the tables exist once per isolate. Every statement is idempotent.
export function ensureSchema(env, extraSchema = []) {
  if (!schemaReady) {
    schemaReady = migrate(env, extraSchema).catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function text(value) {
  if (value == null) return null;
  const result = String(value).trim();
  return result === "" ? null : result;
}

function positiveQuantity(value) {
  const number = Number(value);
  if (value === "" || value == null || !Number.isFinite(number) || number <= 0) {
    throw new HttpError(400, "Kuantiti mesti nombor lebih daripada 0.");
  }
  return number;
}

function stockId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, "Sila pilih item stok.");
  }
  return id;
}

async function readJson(request) {
  try {
    return (await request.json()) ?? {};
  } catch {
    throw new HttpError(400, "Body mesti JSON yang sah.");
  }
}

async function getStock(env, id) {
  const item = await env.DB.prepare("SELECT * FROM stock WHERE id = ?").bind(id).first();
  if (!item) throw new HttpError(404, "Rekod stok tidak dijumpai.");
  return item;
}

async function getMovement(env, id) {
  const movement = await env.DB
    .prepare("SELECT * FROM stock_movements WHERE id = ?")
    .bind(id)
    .first();
  if (!movement) throw new HttpError(404, "Rekod pergerakan tidak dijumpai.");
  return movement;
}

// Inserts a movement row copying item details from the stock row. The row is
// only inserted when the stock row matches `condition`.
function insertMovement(env, fields, condition = "", conditionParams = [], requestId = null) {
  const status = fields.status ?? "COMPLETED";
  return env.DB
    .prepare(
      `INSERT INTO stock_movements
        (movement_type, status, stock_id, item_code, item_name, unit,
         quantity, quantity_change, from_location, to_location,
         reference, party, reason, notes, completed_at, request_id,
         created_by, completed_by)
       SELECT ?, ?, id, item_code, item_name, unit,
         ?, ?, ?, ?, ?, ?, ?, ?,
         CASE WHEN ? = 'COMPLETED' THEN datetime('now') ELSE NULL END, ?,
         ?, CASE WHEN ? = 'COMPLETED' THEN ? ELSE NULL END
       FROM stock
       WHERE id = ?${condition ? ` AND (${condition})` : ""}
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
      fields.stock_id,
      ...conditionParams
    );
}

// Atomically records a movement and applies its effect on the stock row.
// The movement is inserted only if the stock row passes `condition`; the stock
// UPDATE only runs if that movement row exists (matched by a one-off token).
// D1 runs a batch as one transaction, so the two always succeed or fail together.
async function applyMovement(env, fields, condition, conditionParams, setClause, setParams, failure) {
  const requestId = crypto.randomUUID();
  const [insertResult] = await env.DB.batch([
    insertMovement(env, fields, condition, conditionParams, requestId),
    env.DB
      .prepare(
        `UPDATE stock SET ${setClause}
         WHERE id = ? AND EXISTS (SELECT 1 FROM stock_movements WHERE request_id = ?)`
      )
      .bind(...setParams, fields.stock_id, requestId),
  ]);
  const movement = insertResult.results?.[0];
  if (!movement) throw failure;
  return movement;
}

export async function logAdjustment(env, stockIdValue, change, notes, actor) {
  if (!change) return;
  await insertMovement(env, {
    created_by: actor ?? null,
    movement_type: "ADJUSTMENT",
    stock_id: stockIdValue,
    quantity: Math.abs(change),
    quantity_change: change,
    notes,
  }).all();
}

export async function hasPendingOutgoing(env, id) {
  const row = await env.DB
    .prepare(
      "SELECT COUNT(*) AS count FROM stock_movements WHERE stock_id = ? AND movement_type = 'OUTGOING' AND status = 'PENDING'"
    )
    .bind(id)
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

  const stock = Number(url.searchParams.get("stock_id"));
  if (Number.isInteger(stock) && stock > 0) {
    conditions.push("stock_id = ?");
    params.push(stock);
  }

  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 300, 1), 1000);
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const { results } = await env.DB
    .prepare(`SELECT * FROM stock_movements ${where} ORDER BY id DESC LIMIT ${limit}`)
    .bind(...params)
    .all();
  return results;
}

export async function createIncoming(env, request, user) {
  const body = await readJson(request);
  const id = stockId(body.stock_id);
  const quantity = positiveQuantity(body.quantity);
  const item = await getStock(env, id);

  return applyMovement(
    env,
    {
      created_by: user?.name,
      movement_type: "INCOMING",
      stock_id: id,
      quantity,
      quantity_change: quantity,
      to_location: item.location,
      party: text(body.party),
      reference: text(body.reference),
      notes: text(body.notes),
    },
    "",
    [],
    "quantity = quantity + ?",
    [quantity],
    new HttpError(404, "Rekod stok tidak dijumpai.")
  );
}

export async function createOutgoing(env, request, user) {
  const body = await readJson(request);
  const id = stockId(body.stock_id);
  const quantity = positiveQuantity(body.quantity);
  const party = text(body.party);
  if (!party) throw new HttpError(400, "Sila isi pelanggan / destinasi.");

  const item = await getStock(env, id);
  const available = Number(item.quantity) - Number(item.reserved_quantity);

  // Reserve now; quantity is deducted when the order is dispatched.
  return applyMovement(
    env,
    {
      created_by: user?.name,
      movement_type: "OUTGOING",
      status: "PENDING",
      stock_id: id,
      quantity,
      from_location: item.location,
      party,
      reference: text(body.reference),
      notes: text(body.notes),
    },
    "quantity - reserved_quantity >= ?",
    [quantity],
    "reserved_quantity = reserved_quantity + ?",
    [quantity],
    new HttpError(
      409,
      `Stok tidak mencukupi. Tersedia: ${available} ${item.unit}.`
    )
  );
}

async function finishOutgoing(env, id, nextStatus, user) {
  const movement = await getMovement(env, id);
  if (movement.movement_type !== "OUTGOING" || movement.status !== "PENDING") {
    throw new HttpError(409, "Hanya pesanan keluar yang masih pending boleh dikemas kini.");
  }

  const q = Number(movement.quantity);
  const dispatch = nextStatus === "COMPLETED";
  const requestId = crypto.randomUUID();

  const [movementResult] = await env.DB.batch([
    env.DB
      .prepare(
        `UPDATE stock_movements SET
           status = ?,
           quantity_change = ?,
           completed_at = datetime('now'),
           completed_by = ?,
           request_id = ?
         WHERE id = ? AND status = 'PENDING'
           AND EXISTS (SELECT 1 FROM stock WHERE id = ? AND quantity >= ?)
         RETURNING *`
      )
      .bind(nextStatus, dispatch ? -q : 0, user?.name ?? null, requestId, id, movement.stock_id, dispatch ? q : 0),
    env.DB
      .prepare(
        `UPDATE stock SET
           quantity = quantity - ?,
           reserved_quantity = MAX(reserved_quantity - ?, 0)
         WHERE id = ? AND EXISTS (SELECT 1 FROM stock_movements WHERE request_id = ?)`
      )
      .bind(dispatch ? q : 0, q, movement.stock_id, requestId),
  ]);

  const updated = movementResult.results?.[0];
  if (!updated) {
    throw new HttpError(409, "Stok tidak mencukupi untuk dihantar, atau pesanan telah dikemas kini.");
  }
  return updated;
}

export function dispatchOutgoing(env, id, user) {
  return finishOutgoing(env, id, "COMPLETED", user);
}

export function cancelOutgoing(env, id, user) {
  return finishOutgoing(env, id, "CANCELLED", user);
}

export async function createTransfer(env, request, user) {
  const body = await readJson(request);
  const id = stockId(body.stock_id);
  const toLocation = text(body.to_location);
  if (!toLocation) throw new HttpError(400, "Sila isi lokasi baharu.");

  const item = await getStock(env, id);
  if ((item.location ?? "") === toLocation) {
    throw new HttpError(400, "Lokasi baharu sama dengan lokasi semasa.");
  }

  return applyMovement(
    env,
    {
      created_by: user?.name,
      movement_type: "TRANSFER",
      stock_id: id,
      quantity: Number(item.quantity),
      from_location: item.location,
      to_location: toLocation,
      reference: text(body.reference),
      notes: text(body.notes),
    },
    "IFNULL(location, '') = ?",
    [item.location ?? ""],
    "location = ?",
    [toLocation],
    new HttpError(409, "Lokasi item telah berubah. Muat semula dan cuba lagi.")
  );
}

export async function createScrap(env, request, user) {
  const body = await readJson(request);
  const id = stockId(body.stock_id);
  const quantity = positiveQuantity(body.quantity);
  const type = String(body.type || "").toUpperCase();
  if (type !== "SCRAP" && type !== "DEFECT") {
    throw new HttpError(400, "Jenis mesti SCRAP atau DEFECT.");
  }
  const reason = text(body.reason);
  if (!reason) throw new HttpError(400, "Sila nyatakan sebab.");

  const item = await getStock(env, id);
  const available = Number(item.quantity) - Number(item.reserved_quantity);

  return applyMovement(
    env,
    {
      created_by: user?.name,
      movement_type: type,
      stock_id: id,
      quantity,
      quantity_change: -quantity,
      from_location: item.location,
      reason,
      reference: text(body.reference),
      notes: text(body.notes),
    },
    "quantity - reserved_quantity >= ?",
    [quantity],
    "quantity = quantity - ?",
    [quantity],
    new HttpError(
      409,
      `Kuantiti melebihi stok tersedia (${available} ${item.unit}).`
    )
  );
}
