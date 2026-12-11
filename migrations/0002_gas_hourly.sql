-- Gas rollup: one row per UTC hour (aggregated from probe runs).

CREATE TABLE IF NOT EXISTS gas_hourly (
  hour TEXT NOT NULL PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0,
  sum_base_fee REAL NOT NULL DEFAULT 0,
  sum_gas_price REAL NOT NULL DEFAULT 0,
  last_block_number INTEGER NOT NULL DEFAULT 0,
  last_block_tx_count INTEGER NOT NULL DEFAULT 0,
  recorded_at TEXT NOT NULL
) WITHOUT ROWID;
