-- Movement log for incoming, outgoing, transfers, scrap/defect and adjustments.
-- The worker also creates this table automatically on first request, so
-- applying this migration is optional.
-- Apply: npx wrangler d1 migrations apply samwoo-warehouse-db --remote
CREATE TABLE IF NOT EXISTS stock_movements (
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
);
CREATE INDEX IF NOT EXISTS idx_movements_type ON stock_movements (movement_type, status);
CREATE INDEX IF NOT EXISTS idx_movements_stock ON stock_movements (stock_id);
CREATE INDEX IF NOT EXISTS idx_movements_created ON stock_movements (created_at);
CREATE INDEX IF NOT EXISTS idx_movements_request ON stock_movements (request_id);
