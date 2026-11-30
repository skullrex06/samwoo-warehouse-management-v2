-- Stock table used by GET/POST /api/stock.
-- Safe to run on an existing database: IF NOT EXISTS skips creation.
-- Apply: npx wrangler d1 migrations apply samwoo-warehouse-db --remote
CREATE TABLE IF NOT EXISTS stock (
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
);
