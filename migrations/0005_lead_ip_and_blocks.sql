-- Per-IP lead limits: store a salted hash of the sender IP (never the raw IP),
-- plus one row per day x IP for blocked/limited attempts (dedupes Telegram notes).
ALTER TABLE leads ADD COLUMN ip_hash TEXT NOT NULL DEFAULT '';

CREATE TABLE lead_blocks (
  day TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, ip_hash)
) WITHOUT ROWID;
