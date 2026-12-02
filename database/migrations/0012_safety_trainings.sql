PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS safety_trainings (
 id TEXT PRIMARY KEY,title TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',training_type TEXT NOT NULL DEFAULT 'BRIEFING' CHECK(training_type IN ('BRIEFING','COURSE','DRILL','CERTIFICATION')),
 location TEXT NOT NULL DEFAULT '',trainer_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
 starts_at TEXT NOT NULL,expires_at TEXT,created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS safety_training_attendees (
 id TEXT PRIMARY KEY,training_id TEXT NOT NULL REFERENCES safety_trainings(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 status TEXT NOT NULL DEFAULT 'ASSIGNED' CHECK(status IN ('ASSIGNED','ATTENDED','MISSED','PASSED','FAILED')),
 completed_at TEXT,certificate_number TEXT,notes TEXT NOT NULL DEFAULT '',UNIQUE(training_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_training_department_date ON safety_trainings(department_id,starts_at DESC);
CREATE INDEX IF NOT EXISTS idx_training_attendee_user_status ON safety_training_attendees(user_id,status);
