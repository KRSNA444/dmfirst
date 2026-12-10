'use strict';

const crypto = require('node:crypto');

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPassword(password, salt, expectedHash) {
  const derived = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

function generateInviteCode(seed) {
  const num = Number(seed) || Math.floor(Math.random() * 900000 + 100000);
  return `DM${num}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

function computeFrontendSignature(body) {
  const ignored = new Set(['signature', 'track', 'xosoBettingData', 'timestamp']);
  const sorted = {};
  Object.keys(body || {})
    .sort()
    .forEach((key) => {
      if (ignored.has(key)) return;
      const val = body[key];
      if (val !== null && val !== undefined && val !== '') {
        sorted[key] = val === 0 ? 0 : val;
      }
    });
  return crypto.createHash('md5').update(JSON.stringify(sorted)).digest('hex').toUpperCase().slice(0, 32);
}

function verifyFrontendSignature(body) {
  if (!body || typeof body !== 'object' || !body.signature) return true;
  const expected = computeFrontendSignature(body);
  return String(body.signature).toUpperCase() === expected;
}

module.exports = {
  hashPassword,
  verifyPassword,
  generateToken,
  generateInviteCode,
  computeFrontendSignature,
  verifyFrontendSignature
};
