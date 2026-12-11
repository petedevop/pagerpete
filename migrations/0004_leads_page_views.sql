-- Contact-form leads and light, cookie-free page-view tallies.

CREATE TABLE leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  contact TEXT NOT NULL,
  need TEXT NOT NULL,
  tz TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT ''
);

-- One row per UTC day x page x traffic source bucket. No IPs, cookies or user agents.
CREATE TABLE page_views (
  day TEXT NOT NULL,
  path TEXT NOT NULL,
  source TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, path, source)
) WITHOUT ROWID;
