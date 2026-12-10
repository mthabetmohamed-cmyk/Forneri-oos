const fs = require('fs');
const path = require('path');
const { neon } = require('@neondatabase/serverless');
const { hashPassword } = require('./_auth');

let sqlClient = null;
let bootstrapPromise = null;

function getSql() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL environment variable is not set. Add your Neon PostgreSQL connection string in Vercel Project Settings.');
  }
  if (!sqlClient) {
    sqlClient = neon(process.env.DATABASE_URL);
  }
  return sqlClient;
}

function summarizeSeedDay(day) {
  const rows = (day && day.rows) || [];
  let avail = 0;
  const stores = new Set();
  const visits = new Set();
  for (const r of rows) {
    if (r[7]) avail++;
    stores.add(r[9]);
    visits.add(`${r[8]}|${r[9]}|${r[3]}|${r[4]}`);
  }
  return {
    visits: visits.size,
    stores: stores.size,
    checks: rows.length,
    avail,
    oos: rows.length - avail,
    availPct: rows.length ? (avail / rows.length) * 100 : 0,
    skuCount: day && day.meta && day.meta.skus ? day.meta.skus.length : 0,
    rawRows: rows.length
  };
}

function formatDisplayDate(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : String(iso || '');
}

async function runBootstrap() {
  const sql = getSql();

  await sql`
    CREATE TABLE IF NOT EXISTS portal_users (
      id SERIAL PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('client', 'admin')),
      display_label TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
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
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS auth_audit_log (
      id SERIAL PRIMARY KEY,
      username TEXT NOT NULL,
      role TEXT,
      action TEXT NOT NULL,
      details TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS portal_master (
      key TEXT PRIMARY KEY,
      payload_json JSONB NOT NULL,
      file_name TEXT,
      updated_by TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  // Seed/migrate default Client (froneri) & Admin (admin) accounts (salted scrypt hashes)
  const existingUsers = await sql`SELECT username FROM portal_users`;
  const userSet = new Set(existingUsers.map(u => u.username));

  if (userSet.has('fronari') && !userSet.has('froneri')) {
    await sql`UPDATE portal_users SET username = 'froneri' WHERE username = 'fronari'`;
    userSet.delete('fronari');
    userSet.add('froneri');
  } else if (userSet.has('fronari') && userSet.has('froneri')) {
    await sql`DELETE FROM portal_users WHERE username = 'fronari'`;
    userSet.delete('fronari');
  }

  if (!userSet.has('froneri')) {
    const clientPass = process.env.SEED_CLIENT_PASS || '1234';
    await sql`
      INSERT INTO portal_users (username, password_hash, role, display_label)
      VALUES ('froneri', ${hashPassword(clientPass)}, 'client', 'FRONERI Client')
      ON CONFLICT (username) DO NOTHING
    `;
  }

  if (!userSet.has('admin')) {
    const adminPass = process.env.SEED_ADMIN_PASS || 'adhoc27';
    await sql`
      INSERT INTO portal_users (username, password_hash, role, display_label)
      VALUES ('admin', ${hashPassword(adminPass)}, 'admin', 'ADHOC Admin')
      ON CONFLICT (username) DO NOTHING
    `;
  }

  // Seed initial FRONERI base dataset if audit_days is empty
  const dayCountRows = await sql`SELECT COUNT(*)::int AS cnt FROM audit_days`;
  const dayCount = dayCountRows[0] ? dayCountRows[0].cnt : 0;

  if (dayCount === 0) {
    const seedPath = path.join(process.cwd(), 'data', 'seed-base-data.json');
    if (fs.existsSync(seedPath)) {
      const seedData = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
      const meta = seedData.meta || {};
      meta.ad = (meta.ad || []).map(String);
      const reportDate = (meta.dt && meta.dt[0]) || '2026-11-28';
      const displayDate = formatDisplayDate(reportDate);
      const rows = seedData.rows || [];
      const stats = summarizeSeedDay({ meta, rows });

      await sql`
        INSERT INTO audit_days (report_date, display_date, source, files_json, stats_json, meta_json, rows_json, uploaded_by)
        VALUES (
          ${reportDate},
          ${displayDate},
          'builtin',
          NULL,
          ${JSON.stringify(stats)}::jsonb,
          ${JSON.stringify(meta)}::jsonb,
          ${JSON.stringify(rows)}::jsonb,
          'system-seed'
        )
        ON CONFLICT (report_date) DO NOTHING
      `;
    }
  }
}

async function ensureDbReady() {
  if (!bootstrapPromise) {
    bootstrapPromise = runBootstrap().catch(err => {
      bootstrapPromise = null;
      throw err;
    });
  }
  await bootstrapPromise;
  return getSql();
}

async function logAudit(sql, username, role, action, details) {
  try {
    await sql`
      INSERT INTO auth_audit_log (username, role, action, details)
      VALUES (${String(username || 'unknown')}, ${role || null}, ${action}, ${details || null})
    `;
  } catch (e) {
    // Non-fatal logging error
  }
}

module.exports = {
  getSql,
  ensureDbReady,
  logAudit
};
