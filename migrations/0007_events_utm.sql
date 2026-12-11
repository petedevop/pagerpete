-- Cookie-free conversion tallies and optional UTM tags on leads.

CREATE TABLE events (
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  utm_source TEXT NOT NULL DEFAULT '',
  utm_campaign TEXT NOT NULL DEFAULT '',
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, name, utm_source, utm_campaign)
) WITHOUT ROWID;

ALTER TABLE leads ADD COLUMN utm_source TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN utm_campaign TEXT NOT NULL DEFAULT '';