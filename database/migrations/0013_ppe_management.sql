PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS ppe_catalog (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'OTHER' CHECK(category IN ('HEAD','EYE','HAND','BODY','FOOT','RESPIRATORY','FALL_PROTECTION','OTHER')),
  description TEXT NOT NULL DEFAULT '',
  stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK(stock_quantity >= 0),
  unit TEXT NOT NULL DEFAULT 'дана',
  department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS ppe_issues (
  id TEXT PRIMARY KEY,
  catalog_id TEXT NOT NULL REFERENCES ppe_catalog(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  issued_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity > 0),
  issued_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  due_at TEXT,
  expires_at TEXT,
  returned_at TEXT,
  returned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
  issue_condition TEXT NOT NULL DEFAULT 'NEW' CHECK(issue_condition IN ('NEW','GOOD','WORN')),
  return_condition TEXT CHECK(return_condition IN ('GOOD','WORN','DAMAGED','LOST')),
  notes TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_ppe_catalog_department ON ppe_catalog(department_id,is_active);
CREATE INDEX IF NOT EXISTS idx_ppe_issues_user ON ppe_issues(user_id,returned_at,issued_at DESC);
CREATE INDEX IF NOT EXISTS idx_ppe_issues_due ON ppe_issues(due_at,returned_at);
CREATE INDEX IF NOT EXISTS idx_ppe_issues_expiry ON ppe_issues(expires_at,returned_at);
