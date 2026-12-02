-- Add expiry tracking to PPE issued before the expiry field was introduced.
ALTER TABLE ppe_issues ADD COLUMN expires_at TEXT;
CREATE INDEX IF NOT EXISTS idx_ppe_issues_expiry ON ppe_issues(expires_at,returned_at);
