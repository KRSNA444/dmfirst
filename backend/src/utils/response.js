'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf'
};

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin || '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-App-Type, X-App-Version, X-App-Package, Ar-Origin, AR-REAL-IP, noLoading'
  );
  res.setHeader('Access-Control-Allow-Credentials', 'true');
}

function sendJson(res, payload, status = 200) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function apiOk(res, data = null, msg = 'Succeed', msgCode = 0, extra = {}) {
  return sendJson(res, {
    code: 0,
    msg,
    msgCode,
    serviceNowTime: nowSeconds(),
    data,
    ...extra
  });
}

function apiFail(res, msg = 'Failed', code = 1, msgCode = 1, data = null, httpStatus = 200) {
  return sendJson(
    res,
    {
      code,
      msg,
      msgCode,
      serviceNowTime: nowSeconds(),
      data
    },
    httpStatus
  );
}

function sendText(res, content, contentType = 'text/plain; charset=utf-8', status = 200, cache = 'no-store') {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': cache
  });
  res.end(content);
}

function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const stat = fs.statSync(filePath);
  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': stat.size,
    'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=3600'
  });
  fs.createReadStream(filePath).pipe(res);
}

function readBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve({ _raw: raw });
      }
    });
    req.on('error', reject);
  });
}

function getBaseOrigin(req) {
  const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.headers.host || '127.0.0.1:3000';
  return `${proto}://${host}`;
}

module.exports = {
  MIME_TYPES,
  nowSeconds,
  setCorsHeaders,
  sendJson,
  apiOk,
  apiFail,
  sendText,
  sendFile,
  readBody,
  getBaseOrigin
};
