'use strict';

const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');
const WORKSPACE_DIR = path.resolve(ROOT_DIR, '..');
const FRONTEND_DIR = path.join(WORKSPACE_DIR, 'dmfirst_frontend_extracted');
const SITE_DIR = path.join(FRONTEND_DIR, 'site');
const OSS_ASSETS_DIR = path.join(FRONTEND_DIR, 'external-assets', 'ossimg.dmfirst9acting.com');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'dmfirst.db');

module.exports = {
  PORT: Number(process.env.PORT || 3000),
  HOST: process.env.HOST || '127.0.0.1',
  ROOT_DIR,
  SITE_DIR,
  OSS_ASSETS_DIR,
  DATA_DIR,
  DB_PATH,
  TOKEN_TTL_SECONDS: 7 * 24 * 3600,
  REFRESH_TTL_SECONDS: 30 * 24 * 3600,
  STRICT_SIGNATURE: process.env.STRICT_SIGNATURE === '1',
  DEFAULT_CURRENCY: '₹',
  PROJECT_NAME: 'DmFirst'
};
