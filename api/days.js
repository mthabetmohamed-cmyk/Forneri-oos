const { ensureDbReady, logAudit } = require('./_db');
const { getSession, readJsonBody } = require('./_auth');

module.exports = async function handler(req, res) {
  const session = getSession(req);
  if (!session) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  try {
    const sql = await ensureDbReady();

    if (req.method === 'GET') {
      const rows = await sql`
        SELECT
          report_date,
          display_date,
          source,
          files_json,
          stats_json,
          meta_json,
          rows_json,
          uploaded_by,
          EXTRACT(EPOCH FROM saved_at) * 1000 AS saved_at_ms
        FROM audit_days
        ORDER BY report_date ASC
      `;

      const days = rows.map(r => ({
        date: r.report_date,
        displayDate: r.display_date || r.report_date,
        source: r.source || 'upload',
        files: r.files_json || null,
        stats: r.stats_json || null,
        meta: r.meta_json,
        rows: r.rows_json,
        uploadedBy: r.uploaded_by || '',
        savedAt: Math.round(Number(r.saved_at_ms) || Date.now())
      }));

      const masterRows = await sql`
        SELECT
          key,
          payload_json,
          file_name,
          updated_by,
          EXTRACT(EPOCH FROM updated_at) * 1000 AS updated_at_ms
        FROM portal_master
      `;
      const master = { road: null, sku: null };
      for (const mr of masterRows) {
        if (mr.key === 'road' || mr.key === 'sku') {
          master[mr.key] = Object.assign({}, mr.payload_json || {}, {
            fileName: mr.file_name || '',
            updatedBy: mr.updated_by || '',
            updatedAt: Math.round(Number(mr.updated_at_ms) || Date.now())
          });
        }
      }

      return res.status(200).json({ ok: true, storage: 'neon', days, master });
    }

    if (req.method === 'POST') {
      if (session.role !== 'admin') {
        return res.status(403).json({ error: 'Admin privileges required to upload daily data.' });
      }
      const day = await readJsonBody(req);

      // Master reference upload (Road Data with GPS coordinates OR SKU List / MSL)
      if (day && (day.masterKey === 'road' || day.masterKey === 'sku')) {
        if (!day.payload || typeof day.payload !== 'object') {
          return res.status(400).json({ error: 'Invalid master data payload.' });
        }
        const mKey = day.masterKey;
        const fName = String(day.fileName || '').slice(0, 260);
        await sql`
          INSERT INTO portal_master (key, payload_json, file_name, updated_by, updated_at)
          VALUES (
            ${mKey},
            ${JSON.stringify(day.payload)}::jsonb,
            ${fName},
            ${session.user},
            NOW()
          )
          ON CONFLICT (key) DO UPDATE SET
            payload_json = EXCLUDED.payload_json,
            file_name = EXCLUDED.file_name,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW()
        `;
        await logAudit(sql, session.user, session.role, `master_${mKey}_upload`, fName || mKey);
        return res.status(200).json({ ok: true, masterKey: mKey, updatedAt: Date.now() });
      }

      const reportDate = String(day && day.date || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate) || !day.meta || !Array.isArray(day.rows)) {
        return res.status(400).json({ error: 'Invalid daily report payload.' });
      }

      const displayDate = String(day.displayDate || reportDate);
      const source = day.source === 'builtin' ? 'builtin' : 'upload';

      await sql`
        INSERT INTO audit_days (report_date, display_date, source, files_json, stats_json, meta_json, rows_json, uploaded_by, saved_at)
        VALUES (
          ${reportDate},
          ${displayDate},
          ${source},
          ${day.files ? JSON.stringify(day.files) : null}::jsonb,
          ${day.stats ? JSON.stringify(day.stats) : null}::jsonb,
          ${JSON.stringify(day.meta)}::jsonb,
          ${JSON.stringify(day.rows)}::jsonb,
          ${session.user},
          NOW()
        )
        ON CONFLICT (report_date) DO UPDATE SET
          display_date = EXCLUDED.display_date,
          source = EXCLUDED.source,
          files_json = EXCLUDED.files_json,
          stats_json = EXCLUDED.stats_json,
          meta_json = EXCLUDED.meta_json,
          rows_json = EXCLUDED.rows_json,
          uploaded_by = EXCLUDED.uploaded_by,
          saved_at = NOW()
      `;

      await logAudit(sql, session.user, session.role, 'day_upload', `${reportDate} (${day.rows.length} rows)`);
      return res.status(200).json({ ok: true, date: reportDate, rows: day.rows.length });
    }

    if (req.method === 'DELETE') {
      if (session.role !== 'admin') {
        return res.status(403).json({ error: 'Admin privileges required to delete daily data.' });
      }
      const urlObj = new URL(req.url, 'http://localhost');
      const reportDate = String(urlObj.searchParams.get('date') || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) {
        return res.status(400).json({ error: 'Missing or invalid date parameter.' });
      }

      const cntRows = await sql`SELECT COUNT(*)::int AS cnt FROM audit_days`;
      if ((cntRows[0] ? cntRows[0].cnt : 0) <= 1) {
        return res.status(400).json({ error: 'Cannot delete the only remaining report day in the database.' });
      }

      await sql`DELETE FROM audit_days WHERE report_date = ${reportDate}`;
      await logAudit(sql, session.user, session.role, 'day_delete', reportDate);
      return res.status(200).json({ ok: true, deleted: reportDate });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('API /api/days error:', err);
    return res.status(500).json({ error: err.message || 'Database error' });
  }
};
