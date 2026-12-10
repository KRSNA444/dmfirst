'use strict';

const crypto = require('node:crypto');
const { apiOk, apiFail, nowSeconds } = require('../utils/response');
const { hashPassword } = require('../utils/crypto');
const { getPromotionStats, agencyOverviewFields, getAgencyOverview } = require('../services/promotion');

const sessions = new Map();
const remoteLoginWindowMs = 60_000;
let remoteLoginWindowEnds = 0;
let remoteLoginFailures = 0;
const BLOCKED_TABLES = new Set(['sessions', 'otp_codes']);
const HIDDEN_COLUMNS = new Set(['password_hash', 'password_salt', 'google_secret']);

function quoteIdent(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

function safeFields(db, table) {
  const exists = db.prepare("SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name=? AND name NOT LIKE 'sqlite_%'").get(table);
  if (!exists || BLOCKED_TABLES.has(table)) return null;
  return db.prepare(`PRAGMA table_info(${quoteIdent(table)})`).all().filter((c) => !HIDDEN_COLUMNS.has(c.name));
}

function authToken(req) {
  return String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
}

function handleAdminRoutes(endpoint, req, res, db, body, remoteAdmin = false) {
  if (!endpoint.startsWith('/api/admin/')) return false;
  const route = endpoint.slice('/api/admin'.length);
  if (route === '/login') {
    if (remoteAdmin) {
      const now = Date.now();
      if (now >= remoteLoginWindowEnds) {
        remoteLoginWindowEnds = now + remoteLoginWindowMs;
        remoteLoginFailures = 0;
      }
      if (remoteLoginFailures >= 10) {
        res.setHeader('Retry-After', String(Math.ceil((remoteLoginWindowEnds - now) / 1000)));
        apiFail(res, 'Too many login attempts', 1, 1, null, 429);
        return true;
      }
    }
    const expected = process.env.ADMIN_PASSWORD || 'admin123';
    const supplied = String(body.password || '');
    const a = Buffer.from(supplied);
    const b = Buffer.from(expected);
    const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    if (!valid) {
      if (remoteAdmin) remoteLoginFailures += 1;
      apiFail(res, 'Incorrect admin password', 1, 401, null, 401);
      return true;
    }
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, Date.now() + 8 * 60 * 60 * 1000);
    apiOk(res, { token });
    return true;
  }

  const token = authToken(req);
  const expiresAt = sessions.get(token);
  if (!token || !expiresAt || expiresAt < Date.now()) {
    sessions.delete(token);
    apiFail(res, 'Admin login required', 1, 1, null, 401);
    return true;
  }
  sessions.set(token, Date.now() + 8 * 60 * 60 * 1000);

  try {
    if (route === '/logout') {
      sessions.delete(token);
      apiOk(res, { loggedOut: true });
      return true;
    }
    if (route === '/tables') {
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()
        .map(({ name }) => ({ name, count: db.prepare(`SELECT COUNT(*) AS count FROM ${quoteIdent(name)}`).get().count }))
        .filter((t) => !BLOCKED_TABLES.has(t.name));
      apiOk(res, { tables });
      return true;
    }

    if (route === '/subordinate-report') {
      const defaultOwner = () => db.prepare(`
        SELECT users.user_id FROM users JOIN (
          SELECT owner_user_id, report_date FROM team_daily_summaries
          UNION SELECT owner_user_id, report_date FROM team_daily_records
        ) AS reports ON reports.owner_user_id = users.user_id
        ORDER BY reports.report_date DESC, users.user_id LIMIT 1
      `).get()?.user_id ?? db.prepare('SELECT user_id FROM users ORDER BY user_id LIMIT 1').get()?.user_id;
      const userId = Number(body.userId ?? defaultOwner());
      if (!Number.isSafeInteger(userId) || userId <= 0) {
        apiFail(res, 'Enter a valid report owner UID', 1, 1, null, 400);
        return true;
      }
      if (!db.prepare('SELECT 1 FROM users WHERE user_id = ?').get(userId)) {
        apiFail(res, 'Report owner not found', 1, 1, null, 404);
        return true;
      }
      const latest = db.prepare(`
        SELECT report_date FROM team_daily_summaries WHERE owner_user_id = ?
        UNION SELECT report_date FROM team_daily_records WHERE owner_user_id = ?
        ORDER BY report_date DESC LIMIT 1
      `).get(userId, userId);
      const date = body.date || latest?.report_date || new Date(Date.now() + 19800000).toISOString().slice(0, 10);
      const uid = body.uid == null ? null : Number(body.uid);
      const level = Number(body.level ?? -1);
      const page = Number(body.page ?? 1);
      if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          (uid !== null && (!Number.isSafeInteger(uid) || uid <= 0)) ||
          !Number.isSafeInteger(level) || (level !== -1 && level < 1) ||
          !Number.isSafeInteger(page) || page < 1 || page > 1000000) {
        apiFail(res, 'Invalid report filters', 1, 1, null, 400);
        return true;
      }
      const summary = db.prepare('SELECT * FROM team_daily_summaries WHERE owner_user_id = ? AND report_date = ?').get(userId, date);
      const levels = db.prepare('SELECT DISTINCT level FROM team_daily_records WHERE owner_user_id = ? AND report_date = ? ORDER BY level')
        .all(userId, date).map(row => row.level);
      const filter = 'owner_user_id = ? AND report_date = ? AND (? = -1 OR level = ?) AND (? IS NULL OR subordinate_uid = ?)';
      const params = [userId, date, level, level, uid, uid];
      const pageSize = 20;
      const records = db.prepare(`SELECT * FROM team_daily_records WHERE ${filter} ORDER BY id LIMIT ? OFFSET ?`)
        .all(...params, pageSize, (page - 1) * pageSize);
      const {count} = db.prepare(`SELECT COUNT(*) AS count FROM team_daily_records WHERE ${filter}`).get(...params);
      apiOk(res, {userId, date, summary, levels, records, page, pageCount: Math.ceil(count / pageSize)});
      return true;
    }

    const agencyRoute = route === '/agency-overview' || route === '/save-agency-overview';
    if (agencyRoute || route === '/promotion-data' || route === '/save-promotion-data') {
      const userId = Number(body.userId);
      if (!Number.isSafeInteger(userId) || userId <= 0) {
        apiFail(res, 'Enter a valid user ID', 1, 1, null, 400);
        return true;
      }
      const user = db.prepare('SELECT nickname FROM users WHERE user_id = ?').get(userId);
      if (!user) {
        apiFail(res, 'User not found', 1, 1, null, 404);
        return true;
      }
      if (agencyRoute) {
        if (route === '/save-agency-overview') {
          const values = Object.fromEntries(Object.keys(agencyOverviewFields).map(field => [field, body.values?.[field]]));
          const valid = Object.entries(values).every(([field, value]) =>
            Number.isFinite(value) && value >= 0 &&
            (agencyOverviewFields[field] === 'amount' || Number.isSafeInteger(value))
          );
          if (!valid) {
            apiFail(res, 'Enter valid amounts and whole-number counts', 1, 1, null, 400);
            return true;
          }
          db.prepare(`
            INSERT INTO agency_overview_values (user_id, values_json) VALUES (?, ?)
            ON CONFLICT(user_id) DO UPDATE SET values_json = excluded.values_json
          `).run(userId, JSON.stringify(values));
        }
        apiOk(res, { userId, nickname: user.nickname, values: getAgencyOverview(db, userId) });
        return true;
      }
      if (route === '/save-promotion-data') {
        const { weeklyCommission, totalCommission, directSubordinates, teamSubordinates } = body.values || {};
        const amounts = [weeklyCommission, totalCommission];
        const counts = [directSubordinates, teamSubordinates];
        if (!amounts.every(value => Number.isFinite(value) && value >= 0) ||
            !counts.every(value => Number.isSafeInteger(value) && value >= 0)) {
          apiFail(res, 'Enter valid commission amounts and whole-number subordinate counts', 1, 1, null, 400);
          return true;
        }
        db.prepare(`
          INSERT INTO promotion_display_values
            (user_id, weeklyCommission, totalCommission, directSubordinates, teamSubordinates)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            weeklyCommission = excluded.weeklyCommission,
            totalCommission = excluded.totalCommission,
            directSubordinates = excluded.directSubordinates,
            teamSubordinates = excluded.teamSubordinates
        `).run(userId, weeklyCommission, totalCommission, directSubordinates, teamSubordinates);
      }
      apiOk(res, { userId, nickname: user.nickname, values: getPromotionStats(db, userId) });
      return true;
    }

    if (route === '/set-user-password') {
      const userId = Number(body.userId);
      const password = String(body.password || '');
      if (!Number.isSafeInteger(userId) || userId <= 0) {
        apiFail(res, 'Valid user ID required', 1, 400);
        return true;
      }
      if (password.length < 6 || password.length > 128) {
        apiFail(res, 'Password must be between 6 and 128 characters', 1, 400);
        return true;
      }
      const user = db.prepare('SELECT user_id FROM users WHERE user_id = ?').get(userId);
      if (!user) {
        apiFail(res, 'User not found', 1, 404);
        return true;
      }
      const { salt, hash } = hashPassword(password);
      db.prepare('UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE user_id = ?')
        .run(hash, salt, nowSeconds(), userId);
      apiOk(res, { updated: true });
      return true;
    }

    const table = String(body.table || '');
    const columns = safeFields(db, table);
    if (!columns) { apiFail(res, 'Unknown or restricted table', 1, 404); return true; }
    const validCols = new Set(columns.map((c) => c.name));
    const id = quoteIdent(table);
    const primary = columns.filter((c) => c.pk).sort((a, b) => a.pk - b.pk).map((c) => c.name);

    if (route === '/rows') {
      const page = Math.max(1, Math.trunc(Number(body.page || 1)));
      const limit = Math.min(100, Math.max(1, Math.trunc(Number(body.limit || 50))));
      const count = db.prepare(`SELECT COUNT(*) AS count FROM ${id}`).get().count;
      const order = table === 'users' ? 'user_id DESC' : primary.length ? primary.map(quoteIdent).join(',') : 'rowid';
      const rows = db.prepare(`SELECT * FROM ${id} ORDER BY ${order} LIMIT ? OFFSET ?`).all(limit, (page - 1) * limit)
        .map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => !HIDDEN_COLUMNS.has(key))));
      apiOk(res, { columns, primary, rows, page, limit, count });
      return true;
    }

    if (route === '/update' || route === '/delete') {
      if (!primary.length) { apiFail(res, 'This table has no editable primary key', 1, 400); return true; }
      const key = body.key || {};
      if (primary.some((name) => key[name] === undefined)) { apiFail(res, 'Primary key is missing', 1, 400); return true; }
      const where = primary.map((name) => `${quoteIdent(name)} IS ?`).join(' AND ');
      if (route === '/delete') {
        const result = db.prepare(`DELETE FROM ${id} WHERE ${where}`).run(...primary.map((name) => key[name]));
        apiOk(res, { changes: Number(result.changes) });
        return true;
      }
      const data = body.data || {};
      const entries = Object.entries(data).filter(([name]) => validCols.has(name) && !primary.includes(name));
      if (!entries.length) { apiFail(res, 'No editable fields supplied', 1, 400); return true; }
      const result = db.prepare(`UPDATE ${id} SET ${entries.map(([name]) => `${quoteIdent(name)}=?`).join(',')} WHERE ${where}`)
        .run(...entries.map(([, value]) => value), ...primary.map((name) => key[name]));
      apiOk(res, { changes: Number(result.changes) });
      return true;
    }

    if (route === '/insert') {
      const entries = Object.entries(body.data || {}).filter(([name]) => validCols.has(name));
      if (!entries.length) { apiFail(res, 'Enter at least one field', 1, 400); return true; }
      const result = db.prepare(`INSERT INTO ${id} (${entries.map(([name]) => quoteIdent(name)).join(',')}) VALUES (${entries.map(() => '?').join(',')})`)
        .run(...entries.map(([, value]) => value));
      apiOk(res, { lastInsertRowid: Number(result.lastInsertRowid) });
      return true;
    }

    apiFail(res, 'Admin endpoint not found', 1, 404);
    return true;
  } catch (error) {
    apiFail(res, error.message || 'Database operation failed', 1, 400);
    return true;
  }
}

module.exports = { handleAdminRoutes };
