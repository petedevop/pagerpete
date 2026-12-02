-- Retire the incident / SLO-burn system and the unused gas history (2026-11-30).
-- The Worker no longer reads or writes these. Deploy the new Worker FIRST, then apply this,
-- so the old probe job never runs against a missing table.

DROP TABLE incidents;

DROP TABLE gas_hourly;

DELETE FROM snapshots WHERE key = 'history';
