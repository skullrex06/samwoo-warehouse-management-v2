// Shared database schema, migrations and request helpers.

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function readJson(request) {
  try {
    return (await request.json()) ?? {};
  } catch {
    throw new HttpError(400, "Body mesti JSON yang sah.");
  }
}

export function text(value) {
  if (value == null) return null;
  const result = String(value).trim();
  return result === "" ? null : result;
}

// Validates an optional YYYY-MM-DD date; returns null when empty.
export function dateOrNull(value, label = "Tarikh luput") {
  const raw = text(value);
  if (!raw) return null;
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = match && new Date(`${raw}T00:00:00Z`);
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw) {
    throw new HttpError(400, `${label} mesti dalam format YYYY-MM-DD.`);
  }
  return raw;
}

export const DEFAULT_WAREHOUSES = [
  ["MAIN", "Main WH", 1],
  ["MB", "MB WH", 2],
  ["PIG", "PIG WH", 3],
  ["QC_WIP", "QC WIP WH", 4],
];

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS warehouses (
    code TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
    item_name TEXT NOT NULL,
    description TEXT,
    unit TEXT NOT NULL,
    min_stock REAL NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS stock_lots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER NOT NULL,
    warehouse TEXT NOT NULL DEFAULT 'MAIN',
    lot_no TEXT NOT NULL DEFAULT '',
    expiry_date TEXT,
    location TEXT,
    quantity REAL NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    reserved_quantity REAL NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (item_id, warehouse, lot_no)
  )`,
  "CREATE INDEX IF NOT EXISTS idx_lots_item ON stock_lots (item_id)",
  "CREATE INDEX IF NOT EXISTS idx_lots_expiry ON stock_lots (expiry_date)",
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
    completed_by TEXT,
    warehouse TEXT,
    to_warehouse TEXT,
    to_stock_id INTEGER,
    lot_no TEXT,
    expiry_date TEXT,
    updated_by TEXT,
    updated_at TEXT
  )`,
  "CREATE INDEX IF NOT EXISTS idx_movements_type ON stock_movements (movement_type, status)",
  "CREATE INDEX IF NOT EXISTS idx_movements_stock ON stock_movements (stock_id)",
  "CREATE INDEX IF NOT EXISTS idx_movements_created ON stock_movements (created_at)",
  "CREATE INDEX IF NOT EXISTS idx_movements_request ON stock_movements (request_id)",
];

// Columns added to stock_movements after it was first deployed.
const LATER_MOVEMENT_COLUMNS = [
  "created_by TEXT",
  "completed_by TEXT",
  "warehouse TEXT",
  "to_warehouse TEXT",
  "to_stock_id INTEGER",
  "lot_no TEXT",
  "expiry_date TEXT",
  "updated_by TEXT",
  "updated_at TEXT",
];

async function tableExists(env, name) {
  const row = await env.DB
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .bind(name)
    .first();
  return Boolean(row);
}

// The original single `stock` table (one row per item code) is split into
// items + stock_lots. Ids are kept so existing movements and count lines stay
// linked. The old table is renamed to stock_legacy as a backup, not dropped.
async function migrateLegacyStock(env) {
  if (!(await tableExists(env, "stock"))) return;
  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT OR IGNORE INTO items (id, item_code, item_name, description, unit, min_stock)
         SELECT id, item_code, item_name, description, unit, COALESCE(min_stock, 0) FROM stock`
      ),
      env.DB.prepare(
        `INSERT OR IGNORE INTO stock_lots (id, item_id, warehouse, lot_no, location, quantity, reserved_quantity)
         SELECT id, id, 'MAIN', '', location, COALESCE(quantity, 0), COALESCE(reserved_quantity, 0) FROM stock`
      ),
      env.DB.prepare("UPDATE stock_movements SET warehouse = 'MAIN' WHERE warehouse IS NULL"),
      env.DB.prepare("ALTER TABLE stock RENAME TO stock_legacy"),
    ]);
  } catch (error) {
    // Another request may have migrated concurrently; that's fine.
    if (await tableExists(env, "stock")) throw error;
  }
}

async function migrate(env, extraSchema) {
  await env.DB.batch(
    [
      ...SCHEMA,
      ...extraSchema,
      ...DEFAULT_WAREHOUSES.map(
        ([code, name, sort]) =>
          `INSERT OR IGNORE INTO warehouses (code, name, sort) VALUES ('${code}', '${name}', ${sort})`
      ),
    ].map((sql) => env.DB.prepare(sql))
  );

  const { results } = await env.DB.prepare("PRAGMA table_info(stock_movements)").all();
  const existing = new Set(results.map((row) => row.name));
  const missing = LATER_MOVEMENT_COLUMNS.filter((column) => !existing.has(column.split(" ")[0]));
  if (missing.length) {
    await env.DB.batch(
      missing.map((column) => env.DB.prepare(`ALTER TABLE stock_movements ADD COLUMN ${column}`))
    );
  }

  await migrateLegacyStock(env);
}

let schemaReady = null;

// Bump whenever SCHEMA, extra schemas or migrations change, so existing
// databases run the (idempotent) migration once more.
export const SCHEMA_VERSION = 6;

// Fast path: one query when the database is already at SCHEMA_VERSION.
async function migrateIfNeeded(env, extraSchema) {
  try {
    const row = await env.DB.prepare("SELECT value FROM app_meta WHERE key = 'schema_version'").first();
    if (Number(row?.value) === SCHEMA_VERSION) return;
  } catch {
    // app_meta doesn't exist yet: fall through to a full migration.
  }
  await migrate(env, extraSchema);
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT)"),
    env.DB.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('schema_version', ?)").bind(String(SCHEMA_VERSION)),
  ]);
}

// Workers Builds deploys code but does not apply D1 migrations, so make sure
// the schema is current once per isolate. Every step is idempotent.
export function ensureSchema(env, extraSchema = []) {
  if (!schemaReady) {
    schemaReady = migrateIfNeeded(env, extraSchema).catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

// Flattened stock line: lot fields plus its item's fields. `id` is the lot id.
export const LOT_SELECT = `
  SELECT l.id, l.item_id, l.warehouse, l.lot_no, l.expiry_date, l.location,
    l.quantity, l.reserved_quantity, l.created_at, l.updated_at,
    i.item_code, i.item_name, i.description, i.unit, i.min_stock
  FROM stock_lots l
  JOIN items i ON i.id = l.item_id`;

export async function getLot(env, id) {
  const lot = await env.DB.prepare(`${LOT_SELECT} WHERE l.id = ?`).bind(id).first();
  if (!lot) throw new HttpError(404, "Rekod stok tidak dijumpai.");
  return lot;
}

export async function requireWarehouse(env, code) {
  const value = text(code)?.toUpperCase();
  if (!value) throw new HttpError(400, "Sila pilih department.");
  const row = await env.DB
    .prepare("SELECT code FROM warehouses WHERE code = ? AND active = 1")
    .bind(value)
    .first();
  if (!row) throw new HttpError(400, "Department tidak sah.");
  return value;
}
