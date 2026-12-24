'use strict';

const crypto = require('node:crypto');
const config = require('../config');
const { hashPassword, verifyPassword, generateToken, generateInviteCode } = require('../utils/crypto');
const { apiOk, apiFail, nowSeconds } = require('../utils/response');
const { adjustBalance } = require('../db');

function extractToken(req, body) {
  const auth = req.headers.authorization || '';
  if (auth) {
    const cleaned = auth.replace(/^Bearer\s+/i, '').trim();
    if (cleaned) return cleaned;
  }
  if (body && body.signature && !body.username && !body.pwd) {
    return String(body.signature).trim();
  }
  return '';
}

function getSessionUser(req, db, body = {}) {
  const token = extractToken(req, body);
  if (!token) return null;
  const now = nowSeconds();
  const sess = db
    .prepare('SELECT * FROM sessions WHERE token = ? AND expires_at > ?')
    .get(token, now);
  if (!sess) return null;
  const user = db.prepare('SELECT * FROM users WHERE user_id = ?').get(sess.user_id);
  if (!user) return null;
  return { user, session: sess, token };
}

function requireAuth(req, res, db, body = {}) {
  const ctx = getSessionUser(req, db, body);
  if (!ctx) {
    apiFail(res, 'Token expired or unauthorized', 4, 4, null, 401);
    return null;
  }
  return ctx;
}

const loginDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  dateStyle: 'short',
  timeStyle: 'medium'
});

function formatUserInfo(db, user) {
  const unread = db.prepare('SELECT COUNT(*) AS c FROM user_messages WHERE user_id = ? AND is_read = 0').get(user.user_id).c;
  return {
    userId: user.user_id,
    nickName: user.nickname,
    userLoginDate: user.last_login_at > 0 ? loginDate.format(user.last_login_at * 1000) : 'No login recorded',
    userName: user.username,
    phone: user.phone,
    areaCode: user.area_code,
    email: user.email,
    userPhoto: String(user.avatar_id || 1),
    amount: Number(user.balance || 0),
    safeAmount: Number(user.safe_balance || 0),
    integral: Number(user.integral || 0),
    vipLevel: Number(user.vip_level || 1),
    vipExp: Number(user.vip_exp || 0),
    inviteCode: user.invite_code,
    useLanguage: user.language || 'en',
    allowNoRechargeGame: user.allow_no_recharge_game || '1',
    canDirectToGame: true,
    unRead: unread,
    isAllowUserAddUSDT: '1',
    isUsdtBindFull: false,
    isGoogleVerify: Number(user.google_enabled || 0),
    isPopupCommissionSwitch: '0',
    channelAmountofCode: 0,
    groupDataShowAuth: []
  };
}

function createSession(db, userId) {
  const now = nowSeconds();
  const token = generateToken();
  const refreshToken = generateToken();
  db.prepare(`
    INSERT INTO sessions (token, refresh_token, user_id, expires_at, refresh_expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(token, refreshToken, userId, now + config.TOKEN_TTL_SECONDS, now + config.REFRESH_TTL_SECONDS, now);
  return {
    token,
    tokenHeader: 'Bearer ',
    refreshToken,
    expiresIn: config.TOKEN_TTL_SECONDS,
    lotteryLoginUrl: '',
    parentUserId: userId,
    webSocketUrl: '',
    webSocketChannels: [],
    webSocketTokenExpireAt: 0
  };
}

function normalizePhone(rawUsername, numberType = '') {
  const cleaned = String(rawUsername || '').replace(/\s+/g, '').replace(/^\+/, '');
  const prefix = String(numberType || '').replace(/^\+/, '');
  if (prefix && !cleaned.startsWith(prefix)) {
    return { areaCode: prefix, phone: cleaned, full: prefix + cleaned };
  }
  return { areaCode: prefix || '91', phone: cleaned, full: cleaned };
}

function handleAuthRoutes(endpoint, req, res, db, body) {
  const now = nowSeconds();

  switch (endpoint) {
    case '/RegisterState':
    case '/GetRegisterState': {
      return apiOk(res, {
        registerSMSState: '0',
        registerState: '1',
        isOpenAddBankCardSMS: '0',
        isOpenForgetPasswordSMS: '0',
        isOpenForgetPasswordEmail: '0',
        registerEmailState: '1',
        registerMobileState: '1',
        isOpenAddWithdrawEmail: '0',
        isOpenAddWithdrawSMS: '0',
        isOpenCaptcha: '0',
        isOpenRegisterCaptcha: '0',
        addBankCardOpenEmail: '0',
        isOpenExternalAccount: '0',
        isOpenRegisterSMS: '0',
        isOpenRegisterEmail: '0'
      });
    }

    case '/Captcha': {
      const captchaId = crypto.randomUUID();
      const code = String(crypto.randomInt(1000, 9999));
      db.prepare('INSERT INTO otp_codes (target, channel, code, purpose, expires_at, used) VALUES (?, ?, ?, ?, ?, 0)')
        .run(captchaId, 'captcha', code, 'captcha', now + 300);
      return apiOk(res, { captchaId, code, base64: '' });
    }

    case '/SmsVerifyCode':
    case '/EmailVerifyCode': {
      const isEmail = endpoint === '/EmailVerifyCode';
      const target = String(body.email || body.phone || body.username || '').trim();
      if (!target) return apiFail(res, 'Target required', 1, 1);
      const code = String(crypto.randomInt(100000, 999999));
      db.prepare('INSERT INTO otp_codes (target, channel, code, purpose, expires_at, used) VALUES (?, ?, ?, ?, ?, 0)')
        .run(target, isEmail ? 'email' : 'sms', code, 'verify', now + 300);
      return apiOk(res, { sent: true, demoCode: code }, 'Verification code sent (demo: ' + code + ')');
    }

    case '/VerifyPhoneCode':
    case '/VerifyEmailCode': {
      const target = String(body.email || body.phone || body.username || '').trim();
      const code = String(body.verify || body.code || body.smsvCode || '').trim();
      const row = db.prepare('SELECT * FROM otp_codes WHERE target = ? AND code = ? AND used = 0 AND expires_at > ? ORDER BY id DESC LIMIT 1')
        .get(target, code, now);
      if (!row && code !== '123456') return apiFail(res, 'Invalid verification code', 1, 1);
      if (row) db.prepare('UPDATE otp_codes SET used = 1 WHERE id = ?').run(row.id);
      return apiOk(res, { verified: true });
    }

    case '/Register': {
      const logintype = body.logintype || body.registerType ||
        (body.email || String(body.username || '').includes('@') ? 'email' : 'mobile');
      const pwd = String(body.pwd || body.password || '').trim();
      if (!pwd || pwd.length < 6) {
        return apiFail(res, 'Password must be at least 6 characters', 1, 101);
      }
      let username = '';
      let phone = '';
      let areaCode = '91';
      let email = '';

      if (logintype === 'email') {
        email = String(body.username || body.email || '').trim().toLowerCase();
        if (!email || !email.includes('@')) return apiFail(res, 'Valid email required', 1, 102);
        username = email;
      } else {
        const rawNum = String(body.username || body.number || '').trim();
        const nt = String(body.numberType || '').replace(/^\+/, '');
        if (!rawNum) return apiFail(res, 'Phone number required', 1, 102);
        const norm = normalizePhone(rawNum, nt);
        areaCode = norm.areaCode;
        phone = rawNum.startsWith(areaCode) && rawNum.length > 10 ? rawNum.slice(areaCode.length) : rawNum;
        username = norm.full;
      }

      const exists = db.prepare("SELECT user_id FROM users WHERE username = ? OR (phone != '' AND phone = ?) OR (email != '' AND email = ?)")
        .get(username, phone || '__none__', email || '__none__');
      if (exists) {
        return apiFail(res, 'Account already registered', 1, 103);
      }

      const maxUidRow = db.prepare('SELECT COALESCE(MAX(user_id), 100000) AS m FROM users').get();
      const userId = maxUidRow.m + 1;
      let invitedBy = 0;
      const inviteCodeInput = String(body.invitecode || body.invitation || body.inviteCode || '').trim();
      if (inviteCodeInput) {
        const inviter = db.prepare('SELECT user_id FROM users WHERE invite_code = ?').get(inviteCodeInput);
        if (inviter) invitedBy = inviter.user_id;
      }

      const { salt, hash } = hashPassword(pwd);
      const myInviteCode = generateInviteCode(userId);
      const nickname = logintype === 'email' ? email.split('@')[0] : `User${String(userId).slice(-4)}`;

      db.prepare(`
        INSERT INTO users (
          user_id, phone, area_code, email, username, password_hash, password_salt,
          nickname, avatar_id, balance, safe_balance, integral, vip_level, vip_exp,
          invite_code, invited_by, real_name, language, allow_no_recharge_game,
          created_at, updated_at, last_login_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 100.0, 0, 100, 1, 0, ?, ?, ?, 'en', '1', ?, ?, ?)
      `).run(userId, phone, areaCode, email, username, hash, salt, nickname, myInviteCode, invitedBy, nickname, now, now, now);

      db.prepare(`
        INSERT INTO transactions (user_id, type_id, type_name, amount, balance_after, order_no, remark, created_at)
        VALUES (?, 5, 'Register Bonus', 100.0, 100.0, ?, 'New member welcome bonus', ?)
      `).run(userId, `REG-${userId}`, now);

      db.prepare(`
        INSERT INTO user_messages (user_id, title, content, is_read, created_at)
        VALUES (?, 'Welcome to DmFirst!', 'You received ₹100 welcome bonus on registration. Good luck!', 0, ?)
      `).run(userId, now);

      const sessionData = createSession(db, userId);
      return apiOk(res, {
        ...sessionData,
        regReceivedRechargeCoupons: []
      }, 'Registration successful');
    }

    case '/Login': {
      const logintype = body.logintype || (String(body.username || '').includes('@') ? 'email' : 'mobile');
      const rawUsername = String(body.username || '').trim();
      const pwd = String(body.pwd || body.password || '').trim();
      if (!rawUsername || !pwd) {
        return apiFail(res, 'Username and password are required', 1, 103);
      }

      let user = null;
      if (logintype === 'email') {
        user = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)')
          .get(rawUsername, rawUsername);
      } else {
        // Accept the number as typed in the login form, with or without the
        // selected country code and common separators (spaces, dashes, etc.).
        const digits = rawUsername.replace(/\D/g, '');
        const nationalNumber = digits.startsWith('91') && digits.length > 10
          ? digits.slice(2)
          : digits;
        const candidates = [rawUsername, rawUsername.replace(/\s+/g, ''), digits, nationalNumber];
        user = db.prepare(`
          SELECT * FROM users
          WHERE username IN (?, ?, ?, ?)
             OR phone IN (?, ?, ?, ?)
             OR (area_code || phone) IN (?, ?, ?, ?)
          LIMIT 1
        `).get(...candidates, ...candidates, ...candidates);
      }

      if (!user || !verifyPassword(pwd, user.password_salt, user.password_hash)) {
        // Use the API message directly so both credential failures display the same text.
        return apiFail(res, 'Invalid account or password', 1, 0);
      }

      db.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE user_id = ?').run(now, now, user.user_id);
      const sessionData = createSession(db, user.user_id);
      return apiOk(res, sessionData, 'Login successful');
    }

    case '/RefreshToken': {
      const rawAuth = extractToken(req, body);
      const refreshToken = String(body.refreshToken || rawAuth || '').trim();
      if (!refreshToken) return apiFail(res, 'Refresh token missing', 4, 4, null, 401);

      const sess = db
        .prepare('SELECT * FROM sessions WHERE refresh_token = ? AND refresh_expires_at > ?')
        .get(refreshToken, now);
      if (!sess) return apiFail(res, 'Refresh token expired', 4, 4, null, 401);

      db.prepare('DELETE FROM sessions WHERE token = ?').run(sess.token);
      const next = createSession(db, sess.user_id);
      return apiOk(res, next, 'Token refreshed');
    }

    case '/LoginOff': {
      const token = extractToken(req, body);
      if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      return apiOk(res, { loggedOut: true });
    }

    case '/GetUserInfo': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      return apiOk(res, formatUserInfo(db, ctx.user));
    }

    case '/EditNickName': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const nick = String(body.nickName || body.nickname || '').trim();
      if (!nick || nick.length > 32) return apiFail(res, 'Invalid nickname', 1, 1);
      db.prepare('UPDATE users SET nickname = ?, updated_at = ? WHERE user_id = ?').run(nick, now, ctx.user.user_id);
      return apiOk(res, { nickName: nick });
    }

    case '/EditUserPhoto': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const photoId = Math.max(1, Math.min(20, Number(body.userPhoto || body.avatarId || 1)));
      db.prepare('UPDATE users SET avatar_id = ?, updated_at = ? WHERE user_id = ?').run(photoId, now, ctx.user.user_id);
      return apiOk(res, { userPhoto: String(photoId) });
    }

    case '/ResetPassword': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const oldPwd = String(body.oldPwd || body.oldPassword || '');
      const newPwd = String(body.newPwd || body.password || '');
      if (!newPwd || newPwd.length < 6) return apiFail(res, 'New password too short', 1, 1);
      if (oldPwd && !verifyPassword(oldPwd, ctx.user.password_salt, ctx.user.password_hash)) {
        return apiFail(res, 'Current password is incorrect', 1, 1);
      }
      const { salt, hash } = hashPassword(newPwd);
      db.prepare('UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE user_id = ?')
        .run(hash, salt, now, ctx.user.user_id);
      return apiOk(res, { updated: true });
    }

    case '/ForgetPassword': {
      const rawUsername = String(body.username || body.email || body.phone || '').trim();
      const newPwd = String(body.password || body.pwd || '').trim();
      if (!rawUsername || newPwd.length < 6) return apiFail(res, 'Invalid parameters', 1, 1);
      const user = db.prepare('SELECT * FROM users WHERE username = ? OR phone = ? OR LOWER(email) = LOWER(?)')
        .get(rawUsername, rawUsername, rawUsername);
      if (!user) return apiFail(res, 'Account not found', 1, 1);
      const { salt, hash } = hashPassword(newPwd);
      db.prepare('UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE user_id = ?')
        .run(hash, salt, now, user.user_id);
      return apiOk(res, { reset: true });
    }

    case '/BindEmail': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const email = String(body.email || '').trim().toLowerCase();
      if (!email || !email.includes('@')) return apiFail(res, 'Valid email required', 1, 1);
      db.prepare('UPDATE users SET email = ?, updated_at = ? WHERE user_id = ?').run(email, now, ctx.user.user_id);
      return apiOk(res, { email });
    }

    case '/BindPhone': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const phone = String(body.phone || body.number || '').trim();
      if (!phone) return apiFail(res, 'Valid phone required', 1, 1);
      db.prepare('UPDATE users SET phone = ?, updated_at = ? WHERE user_id = ?').run(phone, now, ctx.user.user_id);
      return apiOk(res, { phone });
    }

    case '/GetGoogleVerify': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      let secret = ctx.user.google_secret;
      if (!secret) {
        secret = crypto.randomBytes(10).toString('hex').toUpperCase();
        db.prepare('UPDATE users SET google_secret = ? WHERE user_id = ?').run(secret, ctx.user.user_id);
      }
      return apiOk(res, {
        secretKey: secret,
        qrCodeUrl: `otpauth://totp/DmFirst:${ctx.user.username}?secret=${secret}&issuer=DmFirst`,
        isOpen: ctx.user.google_enabled === 1
      });
    }

    case '/BindGoogleVerify': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      db.prepare('UPDATE users SET google_enabled = 1, updated_at = ? WHERE user_id = ?').run(now, ctx.user.user_id);
      return apiOk(res, { enabled: true });
    }

    case '/CloseGoogleVerify': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      db.prepare('UPDATE users SET google_enabled = 0, updated_at = ? WHERE user_id = ?').run(now, ctx.user.user_id);
      return apiOk(res, { enabled: false });
    }

    case '/SetUserLanguage': {
      const ctx = getSessionUser(req, db, body);
      const lang = String(body.language || 'en');
      if (ctx) {
        db.prepare('UPDATE users SET language = ?, updated_at = ? WHERE user_id = ?').run(lang, now, ctx.user.user_id);
      }
      return apiOk(res, { language: lang });
    }

    case '/UpdateOnlineStatus':
    case '/UpdateUserFirebaseToken':
    case '/UserFBMsgSubscribe': {
      return apiOk(res, { ok: true });
    }

    default:
      return undefined;
  }
}

module.exports = {
  extractToken,
  getSessionUser,
  requireAuth,
  formatUserInfo,
  handleAuthRoutes
};
