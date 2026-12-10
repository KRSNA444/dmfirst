'use strict';

const http = require('node:http');
const fs   = require('node:fs');
const path = require('node:path');

const config   = require('./config');
const { getDb, closeDb } = require('./db');
const {
  setCorsHeaders, sendJson, apiOk, apiFail,
  sendFile, sendText, readBody, getBaseOrigin
} = require('./utils/response');

const { handleAuthRoutes }            = require('./routes/auth');
const { handleHomeAndGameRoutes }     = require('./routes/homeAndGames');
const { handleLotteryRoutes }         = require('./routes/lotteryRoutes');
const { handleWalletRoutes, handleArWalletRoutes } = require('./routes/walletAndSafe');
const { handleActivityAndPromoRoutes } = require('./routes/activityAndPromo');
const { handleAdminRoutes }            = require('./routes/admin');
const { settleDueIssues }             = require('./services/lottery');

// ── Bootstrap DB ─────────────────────────────────────────────────────────────
const db = getDb();

// ── Periodic lottery settlement (every 15 s) ─────────────────────────────────
setInterval(() => {
  try { settleDueIssues(db); } catch (e) { /* ignore */ }
}, 15_000);

// ── Config.js override served to the browser ─────────────────────────────────
function getConfigJs() {
  let { start_date: startDate, end_date: endDate } = db.prepare('SELECT start_date, end_date FROM team_report_settings WHERE id = 1').get() || {};
  const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(`${value}T00:00:00`));
  if (!validDate(startDate)) startDate = '2025-11-26';
  if (!validDate(endDate)) endDate = '2026-11-29';
  if (startDate > endDate) [startDate, endDate] = ['2025-11-26', '2026-11-29'];
  return `window.CONFIG = Object.assign({}, window.CONFIG || {}, { tenant: (window.CONFIG && window.CONFIG.tenant) || "ar103", VITE_API_URL: window.location.origin, TEAM_REPORT_START_DATE: "${startDate}", TEAM_REPORT_END_DATE: "${endDate}" });`;
}

// ── MIME type helper ──────────────────────────────────────────────────────────
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js'  : 'application/javascript; charset=utf-8',
  '.mjs' : 'application/javascript; charset=utf-8',
  '.css' : 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png' : 'image/png',
  '.jpg' : 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif' : 'image/gif',
  '.svg' : 'image/svg+xml',
  '.ico' : 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf' : 'font/ttf',
  '.mp4' : 'video/mp4',
  '.webp': 'image/webp',
};

function mimeFor(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

// ── HTTP server ───────────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {

  // CORS pre-flight & headers
  setCorsHeaders(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
  } catch {
    res.writeHead(400);
    return res.end('Bad Request');
  }

  const pathname    = url.pathname;
  const baseOrigin  = getBaseOrigin ? getBaseOrigin(req) : `http://127.0.0.1:${config.PORT}`;

  const adminPath = pathname.toLowerCase();
  const adminPage = adminPath === '/admin' || adminPath.startsWith('/admin/') || adminPath === '/admin.html';
  const adminApi = pathname.startsWith('/api/admin/');
  const adminPassword = process.env.ADMIN_PASSWORD;
  let remoteAdmin = false;
  if (adminPage || adminApi) {
    const address = req.socket.remoteAddress;
    const local = address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Referrer-Policy', 'same-origin');
    const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    const configuredOrigin = process.env.REMOTE_ADMIN_ORIGIN?.trim().replace(/\/$/, '');
    const httpsOrigin = `https://${url.host}`;
    const forwardedProtocol = req.headers['x-forwarded-proto']?.split(',')[0].trim();
    const remoteAdminHost =
      !localHost && configuredOrigin === httpsOrigin &&
      forwardedProtocol === 'https';
    res.setHeader('Cache-Control', 'no-store');
    if (remoteAdminHost && !(adminPassword?.trim().length >= 20)) {
      return sendText(res, 'Remote Admin requires ADMIN_PASSWORD with at least 20 characters. Update it in Render and deploy again.', 'text/plain; charset=utf-8', 503);
    }
    remoteAdmin = remoteAdminHost;
    if (!(local && localHost) && !remoteAdmin) return sendText(res, 'Not found', 'text/plain; charset=utf-8', 404);
    const allowedOrigin = remoteAdmin ? httpsOrigin : url.origin;
    const requestOrigin = req.headers.origin;
    const sameOriginFetch = req.headers['sec-fetch-site'] === 'same-origin' &&
      (!requestOrigin || requestOrigin === 'null');
    const invalidOrigin = requestOrigin && requestOrigin !== allowedOrigin;
    if (remoteAdmin && adminApi
      ? requestOrigin !== allowedOrigin && !sameOriginFetch
      : invalidOrigin) {
      return sendText(res, 'Forbidden', 'text/plain; charset=utf-8', 403);
    }
  }

  if (adminApi) {
    const body = req.method === 'POST' ? await readBody(req).catch(() => ({})) : {};
    handleAdminRoutes(pathname, req, res, db, body, remoteAdmin);
    return;
  }

  if (adminPage) {
    return sendFile(res, path.join(config.SITE_DIR, 'admin.html'));
  }

  // Keep the captured DmFirst interface at the site root.
  if (pathname === '/') {
    return sendFile(res, path.join(config.SITE_DIR, 'index.html'));
  }

  // ── Health check ───────────────────────────────────────────────────────────
  if (pathname === '/api/webapi/Health') {
    return sendJson(res, { code: 0, msg: 'ok', status: 'ok', service: 'main' });
  }

  // ── ar-wallet routes (cashier / payment gateway) ───────────────────────────
  if (pathname.startsWith('/ar-wallet/')) {
    try {
      let body = {};
      if (req.method === 'POST') body = await readBody(req).catch(() => ({}));
      const handled = handleArWalletRoutes(pathname, req, res, db, body);
      if (handled !== undefined || res.headersSent || res.writableEnded) return;
    } catch (e) { /* fall through */ }
    return sendJson(res, { code: 0, msg: 'ok', data: {} });
  }

  // ── Main webapi routes ─────────────────────────────────────────────────────
  if (pathname.startsWith('/api/webapi/')) {
    const endpoint = '/' + pathname.split('/api/webapi/')[1];

    let body = {};
    if (req.method === 'POST') {
      body = await readBody(req).catch(() => ({}));
    }

    let handled;

    handled = handleAuthRoutes(endpoint, req, res, db, body);
    if (handled !== undefined || res.headersSent || res.writableEnded) return;

    handled = handleHomeAndGameRoutes(endpoint, req, res, db, body, baseOrigin);
    if (handled !== undefined || res.headersSent || res.writableEnded) return;

    handled = handleLotteryRoutes(endpoint, req, res, db, body);
    if (handled !== undefined || res.headersSent || res.writableEnded) return;

    handled = handleWalletRoutes(endpoint, req, res, db, body, baseOrigin);
    if (handled !== undefined || res.headersSent || res.writableEnded) return;

    handled = handleActivityAndPromoRoutes(endpoint, req, res, db, body, baseOrigin);
    if (handled !== undefined || res.writableEnded) return;

    // Unknown endpoint — return a friendly stub
    return apiFail(res, `Endpoint not implemented: ${endpoint}`, 1, 1);
  }

  // ── config.js override ─────────────────────────────────────────────────────
  if (pathname === '/web/config.js' || pathname === '/web/config') {
    return sendText(res, getConfigJs(), 'application/javascript; charset=utf-8');
  }

  // ── OSS image proxy ────────────────────────────────────────────────────────
  if (pathname.startsWith('/ossimg/')) {
    const rel      = pathname.replace(/^\/ossimg\//, '');
    const filePath = path.join(config.OSS_ASSETS_DIR, rel);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return sendFile(res, filePath);
    }
    res.writeHead(404);
    return res.end('Not found');
  }

  // ── Static site files ──────────────────────────────────────────────────────
  if (pathname !== '/') {
    const candidate = path.join(config.SITE_DIR, pathname);
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      res.setHeader('Content-Type', mimeFor(candidate));
      const ext = path.extname(candidate).toLowerCase();
      res.setHeader('Cache-Control', ['.html', '.js', '.css'].includes(ext) ? 'no-cache' : 'public, max-age=3600');
      return fs.createReadStream(candidate).pipe(res);
    }
  }

  // ── SPA fallback → index.html ──────────────────────────────────────────────
  const indexPath = path.join(config.SITE_DIR, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    return fs.createReadStream(indexPath).pipe(res);
  }

  res.writeHead(404);
  res.end('Not found');
});

// ── Start ─────────────────────────────────────────────────────────────────────
server.listen(config.PORT, config.HOST, () => {
  if (process.env.REMOTE_ADMIN_ORIGIN) {
    const passwordReady = process.env.ADMIN_PASSWORD?.trim().length >= 20;
    console.log(passwordReady
      ? 'Remote Admin settings loaded.'
      : 'Remote Admin disabled: ADMIN_PASSWORD must be at least 20 characters.');
  }
  console.log('\n╔══════════════════════════════════════════════╗');
  console.log('║   DmFirst Local Backend — READY              ║');
  console.log('╠══════════════════════════════════════════════╣');
  console.log(`║  🌐  http://127.0.0.1:${config.PORT}                   ║`);
  console.log('║  👤  Login: 9876543210  /  123456            ║');
  console.log('║  💰  Demo balance: ₹5000                     ║');
  console.log('╚══════════════════════════════════════════════╝\n');
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n❌  Port ${config.PORT} is already in use.`);
    console.error('    Kill the other process or set PORT= env var.\n');
  } else {
    console.error('Server error:', err);
  }
  process.exit(1);
});

process.on('SIGINT',  () => { console.log('\nShutting down...'); closeDb(); process.exit(0); });
process.on('SIGTERM', () => { closeDb(); process.exit(0); });
