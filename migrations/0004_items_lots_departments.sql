-- Splits stock into items + stock_lots (item x department x lot) with expiry
-- dates, and adds departments. The worker performs this automatically on its
-- first request (including copying the old `stock` table and renaming it to
-- stock_legacy as a backup), so applying this file by hand is not required.
CREATE TABLE IF NOT EXISTS warehouses (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
INSERT OR IGNORE INTO warehouses (code, name, sort) VALUES
  ('MAIN', 'Main WH', 1), ('MB', 'MB WH', 2), ('PIG', 'PIG WH', 3), ('QC_WIP', 'QC WIP WH', 4);
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  item_name TEXT NOT NULL,
  description TEXT,
  unit TEXT NOT NULL,
  min_stock REAL NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS stock_lots (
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
);
CREATE INDEX IF NOT EXISTS idx_lots_item ON stock_lots (item_id);
CREATE INDEX IF NOT EXISTS idx_lots_expiry ON stock_lots (expiry_date);
