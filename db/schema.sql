-- ADHOC x FRONERI 2026 Portal — Neon PostgreSQL Schema
-- Note: api/_db.js runs this automatically on first request,
-- or you can run it manually in the Neon SQL Editor.

CREATE TABLE IF NOT EXISTS portal_users (
  id SERIAL PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('client', 'admin')),
  display_label TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_days (
  report_date TEXT PRIMARY KEY,
  display_date TEXT,
  source TEXT NOT NULL DEFAULT 'upload',
  files_json JSONB,
  stats_json JSONB,
  meta_json JSONB NOT NULL,
  rows_json JSONB NOT NULL,
  uploaded_by TEXT,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth_audit_log (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL,
  role TEXT,
  action TEXT NOT NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_days_saved_at ON audit_days (saved_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_log_created_at ON auth_audit_log (created_at DESC);
