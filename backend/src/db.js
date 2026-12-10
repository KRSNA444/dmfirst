'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');
const { hashPassword, generateInviteCode } = require('./utils/crypto');
const { nowSeconds } = require('./utils/response');

let dbInstance = null;

function getDb() {
  if (dbInstance) return dbInstance;
  if (config.DB_PATH !== ':memory:') {
    fs.mkdirSync(path.dirname(config.DB_PATH), { recursive: true });
  }
  const db = new DatabaseSync(config.DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  seedDatabase(db);
  dbInstance = db;
  return db;
}

function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL,
      phone TEXT DEFAULT '',
      area_code TEXT DEFAULT '91',
      email TEXT DEFAULT '',
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      nickname TEXT NOT NULL,
      avatar_id INTEGER DEFAULT 1,
      balance REAL DEFAULT 0,
      safe_balance REAL DEFAULT 0,
      integral REAL DEFAULT 0,
      vip_level INTEGER DEFAULT 1,
      vip_exp REAL DEFAULT 0,
      invite_code TEXT UNIQUE NOT NULL,
      invited_by INTEGER DEFAULT 0,
      google_secret TEXT DEFAULT '',
      google_enabled INTEGER DEFAULT 0,
      real_name TEXT DEFAULT '',
      language TEXT DEFAULT 'en',
      allow_no_recharge_game TEXT DEFAULT '1',
      total_recharge REAL DEFAULT 0,
      recharge_times INTEGER DEFAULT 0,
      total_bet REAL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      last_login_at INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      refresh_token TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      refresh_expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS otp_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      target TEXT NOT NULL,
      channel TEXT NOT NULL,
      code TEXT NOT NULL,
      purpose TEXT DEFAULT 'auth',
      expires_at INTEGER NOT NULL,
      used INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS user_withdraw_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      withdraw_type INTEGER NOT NULL,
      bank_name TEXT DEFAULT '',
      account_name TEXT DEFAULT '',
      account_no TEXT DEFAULT '',
      ifsc_or_network TEXT DEFAULT '',
      upi_id TEXT DEFAULT '',
      mobile_no TEXT DEFAULT '',
      is_default INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recharge_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_no TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL,
      pay_type_id INTEGER NOT NULL,
      pay_name TEXT NOT NULL,
      channel_name TEXT DEFAULT '',
      amount REAL NOT NULL,
      bonus_amount REAL DEFAULT 0,
      status INTEGER DEFAULT 0,
      utr TEXT DEFAULT '',
      pay_url TEXT DEFAULT '',
      created_at INTEGER NOT NULL,
      completed_at INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS withdraw_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_no TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL,
      withdraw_type INTEGER NOT NULL,
      account_id INTEGER DEFAULT 0,
      account_summary TEXT DEFAULT '',
      amount REAL NOT NULL,
      fee REAL DEFAULT 0,
      actual_amount REAL NOT NULL,
      status INTEGER DEFAULT 0,
      remark TEXT DEFAULT '',
      created_at INTEGER NOT NULL,
      processed_at INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type_id INTEGER NOT NULL,
      type_name TEXT NOT NULL,
      amount REAL NOT NULL,
      balance_after REAL NOT NULL,
      order_no TEXT DEFAULT '',
      remark TEXT DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS safe_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      direction TEXT NOT NULL,
      amount REAL NOT NULL,
      balance_after REAL NOT NULL,
      safe_after REAL NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS banners (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      banner_url TEXT NOT NULL,
      jump_link_type INTEGER DEFAULT 1,
      category_type INTEGER DEFAULT 0,
      vendor_code TEXT DEFAULT '',
      game_code TEXT DEFAULT '',
      url TEXT DEFAULT '',
      sort INTEGER DEFAULT 0,
      state INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS game_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_code TEXT UNIQUE NOT NULL,
      category_name TEXT NOT NULL,
      category_img TEXT NOT NULL,
      sort INTEGER DEFAULT 0,
      state INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS games (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_code TEXT NOT NULL,
      vendor_code TEXT NOT NULL,
      vendor_name TEXT DEFAULT '',
      game_code TEXT NOT NULL,
      game_name_en TEXT NOT NULL,
      img_url TEXT NOT NULL,
      state INTEGER DEFAULT 1,
      is_maintain INTEGER DEFAULT 0,
      is_hot INTEGER DEFAULT 0,
      is_platform INTEGER DEFAULT 0,
      sort INTEGER DEFAULT 0,
      win_rate REAL DEFAULT 97.5
    );

    CREATE TABLE IF NOT EXISTS site_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      site_message TEXT NOT NULL,
      is_popup INTEGER DEFAULT 0,
      sort INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      is_read INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lottery_issues (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_group TEXT NOT NULL,
      type_id INTEGER NOT NULL,
      issue_number TEXT NOT NULL,
      start_time INTEGER NOT NULL,
      end_time INTEGER NOT NULL,
      status TEXT DEFAULT 'open',
      result_json TEXT DEFAULT '',
      block_number INTEGER DEFAULT 0,
      block_hash TEXT DEFAULT '',
      created_at INTEGER NOT NULL,
      UNIQUE(game_group, type_id, issue_number)
    );

    CREATE TABLE IF NOT EXISTS lottery_bets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_no TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL,
      game_group TEXT NOT NULL,
      type_id INTEGER NOT NULL,
      issue_number TEXT NOT NULL,
      select_type TEXT NOT NULL,
      select_value TEXT NOT NULL,
      amount REAL NOT NULL,
      bet_count INTEGER DEFAULT 1,
      multiple INTEGER DEFAULT 1,
      fee REAL DEFAULT 0,
      win_amount REAL DEFAULT 0,
      status TEXT DEFAULT 'pending',
      result_json TEXT DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_checkins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      checkin_date TEXT NOT NULL,
      consecutive_days INTEGER DEFAULT 1,
      reward_amount REAL NOT NULL,
      created_at INTEGER NOT NULL,
      UNIQUE(user_id, checkin_date)
    );

    CREATE TABLE IF NOT EXISTS activity_claims (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      claim_key TEXT NOT NULL,
      amount REAL NOT NULL,
      metadata_json TEXT DEFAULT '{}',
      created_at INTEGER NOT NULL,
      UNIQUE(user_id, claim_key)
    );

    CREATE TABLE IF NOT EXISTS gift_codes (
      code TEXT PRIMARY KEY,
      reward_amount REAL NOT NULL,
      max_uses INTEGER DEFAULT 1000,
      used_count INTEGER DEFAULT 0,
      expires_at INTEGER NOT NULL,
      state INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS gift_redemptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      code TEXT NOT NULL,
      amount REAL NOT NULL,
      created_at INTEGER NOT NULL,
      UNIQUE(user_id, code)
    );

    CREATE TABLE IF NOT EXISTS turntable_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      wheel_type TEXT NOT NULL,
      prize_name TEXT NOT NULL,
      prize_amount REAL NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS code_wash_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      category_name TEXT NOT NULL,
      bet_amount REAL NOT NULL,
      rebate_rate REAL NOT NULL,
      rebate_amount REAL NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS point_products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      points_cost INTEGER NOT NULL,
      cash_value REAL DEFAULT 0,
      img_url TEXT NOT NULL,
      stock INTEGER DEFAULT 999,
      state INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS point_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_no TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      product_name TEXT NOT NULL,
      points_cost INTEGER NOT NULL,
      address_json TEXT DEFAULT '{}',
      status INTEGER DEFAULT 1,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_addresses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      recipient TEXT NOT NULL,
      phone TEXT NOT NULL,
      address TEXT NOT NULL,
      is_default INTEGER DEFAULT 1,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS feedbacks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      contact TEXT DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS commissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      from_user_id INTEGER NOT NULL,
      level INTEGER DEFAULT 1,
      bet_amount REAL NOT NULL,
      commission_amount REAL NOT NULL,
      settle_date TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS team_daily_summaries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_user_id INTEGER NOT NULL,
      report_date TEXT NOT NULL,
      recahrge_count INTEGER NOT NULL DEFAULT 0,
      recahrge_amount_sum REAL NOT NULL DEFAULT 0,
      bet_count_sum INTEGER NOT NULL DEFAULT 0,
      bet_amount_sum REAL NOT NULL DEFAULT 0,
      first_recahrge_count INTEGER NOT NULL DEFAULT 0,
      first_recahrge_amount_sum REAL NOT NULL DEFAULT 0,
      UNIQUE(owner_user_id, report_date)
    );

    CREATE TABLE IF NOT EXISTS team_report_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      start_date TEXT NOT NULL DEFAULT '2025-11-26',
      end_date TEXT NOT NULL DEFAULT '2026-11-29'
    );

    CREATE TABLE IF NOT EXISTS team_daily_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_user_id INTEGER NOT NULL,
      report_date TEXT NOT NULL,
      subordinate_uid INTEGER NOT NULL,
      level INTEGER NOT NULL DEFAULT 1,
      recharge_amount REAL NOT NULL DEFAULT 0,
      bet_amount REAL NOT NULL DEFAULT 0,
      commission_amount REAL NOT NULL DEFAULT 0,
      search_time TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS agency_overview_values (
      user_id INTEGER PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
      values_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS promotion_display_values (
      user_id INTEGER PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
      weeklyCommission REAL NOT NULL,
      totalCommission REAL NOT NULL,
      directSubordinates INTEGER NOT NULL,
      teamSubordinates INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS kv_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL
    );
  `);
}

function seedDatabase(db) {
  const now = nowSeconds();
  const seedSetting = db.prepare('INSERT OR IGNORE INTO kv_settings (key, value_json) VALUES (?, ?)');
  seedSetting.run('agency_rebate_rules', JSON.stringify([
    { level: 1, rate: '2.0%', desc: 'Direct subordinate betting rebate' },
    { level: 2, rate: '0.8%', desc: 'Tier-2 subordinate betting rebate' },
    { level: 3, rate: '0.3%', desc: 'Tier-3 subordinate betting rebate' }
  ]));
  seedSetting.run('partner_reward_per_invite', JSON.stringify(50));
  seedSetting.run('agency_customer_service', JSON.stringify({ link: '', type: 0 }));
  db.prepare(`INSERT OR IGNORE INTO team_report_settings (id, start_date, end_date) VALUES (1, '2025-11-26', '2026-11-29')`).run();

  // 1. Seed demo account if no users exist
  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (userCount === 0) {
    const { salt, hash } = hashPassword('123456');
    db.prepare(`
      INSERT INTO users (
        user_id, phone, area_code, email, username, password_hash, password_salt,
        nickname, avatar_id, balance, safe_balance, integral, vip_level, vip_exp,
        invite_code, invited_by, real_name, language, allow_no_recharge_game,
        total_recharge, recharge_times, total_bet, created_at, updated_at, last_login_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      100001, '9876543210', '91', 'demo@dmfirst.local', '919876543210', hash, salt,
      'DemoPlayer', 1, 5000.0, 1200.0, 850, 2, 3200,
      'DM100001', 0, 'Demo Player', 'en', '1',
      2000.0, 2, 3200.0, now, now, now
    );

    const sub = hashPassword('123456');
    db.prepare(`
      INSERT INTO users (
        user_id, phone, area_code, email, username, password_hash, password_salt,
        nickname, avatar_id, balance, safe_balance, integral, vip_level, vip_exp,
        invite_code, invited_by, real_name, language, allow_no_recharge_game,
        total_recharge, recharge_times, total_bet, created_at, updated_at, last_login_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      100002, '9123456789', '91', 'member2@dmfirst.local', '919123456789', sub.hash, sub.salt,
      'MemberTwo', 3, 1800.0, 0, 200, 1, 900,
      'DM100002', 100001, 'Member Two', 'en', '1',
      1000.0, 1, 900.0, now - 86400, now, now
    );

    db.prepare(`
      INSERT INTO user_withdraw_accounts (user_id, withdraw_type, bank_name, account_name, account_no, ifsc_or_network, upi_id, mobile_no, is_default, created_at)
      VALUES (?, 1, 'HDFC Bank', 'Demo Player', '50100234891234', 'HDFC0001234', '', '9876543210', 1, ?)
    `).run(100001, now);

    db.prepare(`
      INSERT INTO user_withdraw_accounts (user_id, withdraw_type, bank_name, account_name, account_no, ifsc_or_network, upi_id, mobile_no, is_default, created_at)
      VALUES (?, 2, 'UPI', 'Demo Player', '', '', 'demoplayer@okaxis', '9876543210', 1, ?)
    `).run(100001, now);

    db.prepare(`
      INSERT INTO user_messages (user_id, title, content, is_read, created_at)
      VALUES
        (100001, 'Welcome to DmFirst!', 'Your account is active with starter bonus funds. Try WinGo, K3, 5D, or Slots!', 0, ?),
        (100001, 'Daily Check-In Available', 'Claim consecutive daily check-in rewards from the Activity page.', 0, ?)
    `).run(now, now - 3600);

    db.prepare(`
      INSERT INTO transactions (user_id, type_id, type_name, amount, balance_after, order_no, remark, created_at)
      VALUES
        (100001, 1, 'Deposit', 2000.0, 2000.0, 'RC-SEED-001', 'Initial wallet deposit', ?),
        (100001, 5, 'Activity Bonus', 3000.0, 5000.0, 'BN-SEED-002', 'Welcome bonus credit', ?)
    `).run(now - 7200, now - 3600);

    db.prepare(`
      INSERT INTO commissions (user_id, from_user_id, level, bet_amount, commission_amount, settle_date, created_at)
      VALUES (100001, 100002, 1, 900.0, 18.0, ?, ?)
    `).run(new Date().toISOString().slice(0, 10), now - 3600);
  }

  // 2. Banners
  if (db.prepare('SELECT COUNT(*) AS c FROM banners').get().c === 0) {
    const insertBanner = db.prepare(`
      INSERT INTO banners (title, banner_url, jump_link_type, category_type, vendor_code, game_code, url, sort, state)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    insertBanner.run('Welcome Bonus & Daily Rewards', '/ossimg/dmfirst/banner/Banner_2026091313014259s9.png', 1, 3, '', '', '', 1);
    insertBanner.run('JILI Super Slots Carnival', '/ossimg/dmfirst/banner/Banner_20260913130127tume.png', 1, 0, 'JILI', '224', '', 2);
    insertBanner.run('Aviator & Crash Specials', '/ossimg/dmfirst/banner/Banner_202609131301132qwx.png', 1, 0, 'SPRIBE', 'aviator', '', 3);
  }

  // 3. Game categories (mapped to extracted SVGs)
  if (db.prepare('SELECT COUNT(*) AS c FROM game_categories').get().c === 0) {
    const cats = [
      ['popular', 'Popular', '/ossimg/dmfirst/gamecategory/gamecategory_20260828175955n6fy.svg', 1],
      ['lottery', 'Lottery', '/ossimg/dmfirst/gamecategory/gamecategory_2026082817582823w7.svg', 2],
      ['flash', 'Mini Games', '/ossimg/dmfirst/gamecategory/gamecategory_20260828175945bxmx.svg', 3],
      ['slot', 'Slots', '/ossimg/dmfirst/gamecategory/gamecategory_20260828175820s8s8.svg', 4],
      ['fish', 'Fishing', '/ossimg/dmfirst/gamecategory/gamecategory_20260828175934jxbw.svg', 5],
      ['casino', 'Casino', '/ossimg/dmfirst/gamecategory/gamecategory_20260828175843tyw5.svg', 6],
      ['sport', 'Sports', '/ossimg/dmfirst/gamecategory/gamecategory_202608281758544292.svg', 7],
      ['pvc', 'PVC / Chess', '/ossimg/dmfirst/gamecategory/gamecategory_2026082817590968mq.svg', 8]
    ];
    const stmt = db.prepare('INSERT INTO game_categories (category_code, category_name, category_img, sort, state) VALUES (?, ?, ?, ?, 1)');
    for (const c of cats) stmt.run(...c);
  }

  // 4. Games catalog using every extracted local game logo & vendor logo
  if (db.prepare('SELECT COUNT(*) AS c FROM games').get().c === 0) {
    const ins = db.prepare(`
      INSERT INTO games (category_code, vendor_code, vendor_name, game_code, game_name_en, img_url, state, is_maintain, is_hot, is_platform, sort, win_rate)
      VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?, ?)
    `);

    const slotGames = [
      ['JILI', 'JILI', '224', 'Super Ace', '/ossimg/dmfirst/gamelogo/JILI/224.png', 1, 1, 1, 98.2],
      ['JILI', 'JILI', '51', 'Money Coming', '/ossimg/dmfirst/gamelogo/JILI/51.png', 1, 1, 2, 97.9],
      ['JILI', 'JILI', '229', 'Fortune Gems 2', '/ossimg/dmfirst/gamelogo/JILI/229.png', 1, 0, 3, 97.6],
      ['JILI', 'JILI', '223', 'Fortune Gems', '/ossimg/dmfirst/gamelogo/JILI/223.png', 1, 0, 4, 97.4],
      ['JILI', 'JILI', '696', 'Super Ace Deluxe', '/ossimg/dmfirst/gamelogo/JILI/696.png', 1, 0, 5, 98.0],
      ['JILI', 'JILI', '300', 'Charge Buffalo', '/ossimg/dmfirst/gamelogo/JILI/300.png', 0, 0, 6, 97.1],
      ['JILI', 'JILI', '235', 'Golden Empire', '/ossimg/dmfirst/gamelogo/JILI/235.png', 0, 0, 7, 97.3],
      ['JILI', 'JILI', '664', '3 Coin Treasures', '/ossimg/dmfirst/gamelogo/JILI/664.png', 0, 0, 8, 96.8],
      ['JILI', 'JILI', '32', 'Mega Ace', '/ossimg/dmfirst/gamelogo/JILI/32.png', 0, 0, 9, 97.0],
      ['JILI', 'JILI', '82', 'Fortune Pig', '/ossimg/dmfirst/gamelogo/JILI/82.png', 0, 0, 10, 96.9],
      ['JILI', 'JILI', '74', 'Mega Fishing', '/ossimg/dmfirst/gamelogo/JILI/74.png', 0, 0, 11, 97.2],
      ['JILI', 'JILI', '1', 'Royal Fishing', '/ossimg/dmfirst/gamelogo/JILI/1.png', 0, 0, 12, 97.0],
      ['JILI', 'JILI', '20', 'Bombing Fishing', '/ossimg/dmfirst/gamelogo/JILI/20.png', 0, 0, 13, 96.7],
      ['PG', 'PG Soft', 'PG_126', 'Fortune Tiger', '/ossimg/dmfirst/vendorlogo/vendorlogo_20260825183200snf1.png', 1, 1, 14, 98.1],
      ['PG', 'PG Soft', 'PG_98', 'Fortune Ox', '/ossimg/dmfirst/vendorlogo/vendorlogo_20260825182212netw.png', 0, 0, 15, 97.5],
      ['JDB', 'JDB', '7001', 'Dragon Fishing', '/ossimg/dmfirst/gamelogo/JDB/7001.png', 1, 0, 16, 97.4],
      ['JDB', 'JDB', '7006', 'Fishing Disco', '/ossimg/dmfirst/gamelogo/JDB/7006.png', 0, 0, 17, 97.0],
      ['CQ9', 'CQ9', 'AT01', 'Oneshot Fishing', '/ossimg/dmfirst/gamelogo/CQ9/AT01.png', 0, 0, 18, 97.1],
      ['G9', '9G', 'slots-Phoenix', 'Phoenix', '/ossimg/dmfirst/gamelogo/G9/slots-Phoenix.png', 1, 0, 19, 97.8],
      ['G9', '9G', 'slots-777Diamonds', '777 Diamonds', '/ossimg/dmfirst/gamelogo/G9/slots-777Diamonds.png', 0, 0, 20, 97.3],
      ['NG', 'NG', '3014', 'Dragon Fortune', '/ossimg/dmfirst/gamelogo/NG/3014.png', 0, 0, 21, 96.9],
      ['PP', 'Pragmatic Play', 'vs20olympgate', 'Gates of Olympus', '/ossimg/dmfirst/vendorlogo/vendorlogo_202608251822261t1g.png', 1, 1, 22, 98.0],
      ['AG', 'AG Slots', 'AG_01', 'Golden Dragon', '/ossimg/dmfirst/vendorlogo/vendorlogo_202608251821182j3d.png', 0, 0, 23, 97.2]
    ];
    for (const g of slotGames) ins.run('slot', ...g);

    const flashGames = [
      ['SPRIBE', 'Spribe', 'aviator', 'Aviator', '/ossimg/dmfirst/gamelogo/SPRIBE/aviator.png', 1, 1, 1, 98.5],
      ['SPRIBE', 'Spribe', 'mines', 'Mines', '/ossimg/dmfirst/gamelogo/SPRIBE/mines.png', 1, 1, 2, 98.2],
      ['TB_Chess', 'TB Games', '800', 'Crash Cricket', '/ossimg/dmfirst/gamelogo/TB_Chess/800_20260917065341672.jpeg', 1, 0, 3, 97.7],
      ['TB_Chess', 'TB Games', '810', 'Limbo', '/ossimg/dmfirst/gamelogo/TB_Chess/810.png', 1, 0, 4, 97.9],
      ['TB_Chess', 'TB Games', '110', 'Hi-Lo', '/ossimg/dmfirst/gamelogo/TB_Chess/110.png', 0, 0, 5, 97.5],
      ['TB_Chess', 'TB Games', '124', 'Plinko', '/ossimg/dmfirst/gamelogo/TB_Chess/124.png', 0, 0, 6, 97.6],
      ['TB_Chess', 'TB Games', '130', 'Dice', '/ossimg/dmfirst/gamelogo/TB_Chess/130.png', 0, 0, 7, 97.8],
      ['TB_Chess', 'TB Games', '909', 'Wheel Turbo', '/ossimg/dmfirst/gamelogo/TB_Chess/909.png', 0, 0, 8, 97.4]
    ];
    for (const g of flashGames) ins.run('flash', ...g);

    const fishGames = [
      ['JILI', 'JILI', '1', 'Royal Fishing', '/ossimg/dmfirst/gamelogo/JILI/1.png', 1, 0, 1, 97.4],
      ['JILI', 'JILI', '20', 'Bombing Fishing', '/ossimg/dmfirst/gamelogo/JILI/20.png', 0, 0, 2, 97.1],
      ['JILI', 'JILI', '74', 'Mega Fishing', '/ossimg/dmfirst/gamelogo/JILI/74.png', 1, 0, 3, 97.6],
      ['JILI', 'JILI', '82', 'Happy Fishing', '/ossimg/dmfirst/gamelogo/JILI/82.png', 0, 0, 4, 97.0],
      ['JDB', 'JDB', '7001', 'Dragon Fishing', '/ossimg/dmfirst/gamelogo/JDB/7001.png', 1, 0, 5, 97.5],
      ['JDB', 'JDB', '7006', 'Fishing Disco', '/ossimg/dmfirst/gamelogo/JDB/7006.png', 0, 0, 6, 97.0],
      ['CQ9', 'CQ9', 'AT01', 'Oneshot Fishing', '/ossimg/dmfirst/gamelogo/CQ9/AT01.png', 0, 0, 7, 96.9]
    ];
    for (const g of fishGames) ins.run('fish', ...g);

    const casinoGames = [
      ['Evolution', 'Evolution', 'EVO_BAC', 'Evolution Live Baccarat', '/ossimg/dmfirst/vendorlogo/vendorlogo_20260825182246gjfp.png', 1, 1, 1, 98.4],
      ['AG_Video', 'AG Live', 'AG_LIVE', 'AG Live Casino', '/ossimg/dmfirst/vendorlogo/vendorlogo_20260825182046pygc.png', 0, 0, 2, 97.8],
      ['DG', 'Dream Gaming', 'DG_LIVE', 'DG Live Hall', '/ossimg/dmfirst/vendorlogo/vendorlogo_20260825182144ixg5.png', 0, 0, 3, 97.5],
      ['WM', 'WM Casino', 'WM_LIVE', 'WM Live Roulette', '/ossimg/dmfirst/vendorlogo/vendorlogo_20260825182606tdip.png', 0, 0, 4, 97.6],
      ['Sexy', 'AE Sexy', 'SEXY_LIVE', 'AE Sexy Baccarat', '/ossimg/dmfirst/vendorlogo/vendorlogo_20260825182659fex4.png', 0, 0, 5, 97.9]
    ];
    for (const g of casinoGames) ins.run('casino', ...g);

    const sportGames = [
      ['Wickets9', '9Wickets', 'W9_CRICKET', '9Wickets Exchange', '/ossimg/dmfirst/vendorlogo/vendorlogo_202609101849372w4p.jpg', 1, 1, 1, 98.0],
      ['SaBa', 'SABA Sports', 'SABA_MAIN', 'SABA Sportsbook', '/ossimg/dmfirst/vendorlogo/vendorlogo_202608261544204l3m.png', 0, 0, 2, 97.5],
      ['CMD', 'CMD368', 'CMD_MAIN', 'CMD368 Sports', '/ossimg/dmfirst/vendorlogo/vendorlogo_202608261544589mbh.png', 0, 0, 3, 97.4],
      ['IM', 'IM Sports', 'IM_MAIN', 'IM Esports & Sports', '/ossimg/dmfirst/vendorlogo/vendorlogo_20260825182732qmo9.png', 0, 0, 4, 97.3]
    ];
    for (const g of sportGames) ins.run('sport', ...g);

    const pvcGames = [
      ['TB_Chess', 'V8 Poker', '110', 'Teen Patti', '/ossimg/dmfirst/gamelogo/TB_Chess/110.png', 1, 0, 1, 97.5],
      ['TB_Chess', 'V8 Poker', '124', 'Rummy Classic', '/ossimg/dmfirst/gamelogo/TB_Chess/124.png', 0, 0, 2, 97.4],
      ['TB_Chess', 'V8 Poker', '130', 'Andar Bahar', '/ossimg/dmfirst/gamelogo/TB_Chess/130.png', 1, 0, 3, 97.8],
      ['KM', 'KingMaker', 'KM_01', '7 Up 7 Down', '/ossimg/dmfirst/vendorlogo/vendorlogo_20260825182818v4jc.png', 0, 0, 4, 97.2],
      ['V8', 'V8 Card', 'V8_01', 'Black Jack', '/ossimg/dmfirst/vendorlogo/vendorlogo_20260825182402dup2.png', 0, 0, 5, 97.6],
      ['KY', 'KaiYuan', 'KY_01', 'Baccarat Table', '/ossimg/dmfirst/vendorlogo/vendorlogo_20260825182431vf5a.png', 0, 0, 6, 97.3],
      ['Card365', '365 Games', 'C365_01', 'Ludo Rush', '/ossimg/dmfirst/vendorlogo/vendorlogo_20260825182524j7cf.png', 0, 0, 7, 97.1]
    ];
    for (const g of pvcGames) ins.run('pvc', ...g);
  }

  // 5. Site messages
  if (db.prepare('SELECT COUNT(*) AS c FROM site_messages').get().c === 0) {
    const ins = db.prepare('INSERT INTO site_messages (title, site_message, is_popup, sort, created_at) VALUES (?, ?, ?, ?, ?)');
    ins.run('DmFirst Official Launch', 'Welcome to DmFirst Official! Fast UPI/USDT deposits, instant WinGo/K3/5D draws, and daily VIP rebates.', 0, 1, now);
    ins.run('Daily Check-In & First Recharge Bonus', 'Complete your daily check-in and claim up to ₹500 bonus in the Activity Center.', 0, 2, now - 1800);
    ins.run('Demo Account Ready', 'Tip: Login with 9876543210 / 123456 or register a new account anytime!', 1, 3, now - 3600);
  }

  // 6. Gift codes
  if (db.prepare('SELECT COUNT(*) AS c FROM gift_codes').get().c === 0) {
    const ins = db.prepare('INSERT INTO gift_codes (code, reward_amount, max_uses, used_count, expires_at, state) VALUES (?, ?, ?, 0, ?, 1)');
    ins.run('DMFIRST2026', 188, 5000, now + 365 * 86400);
    ins.run('WELCOME100', 100, 5000, now + 365 * 86400);
    ins.run('VIP888', 288, 1000, now + 365 * 86400);
  }

  // 7. Point mall products
  if (db.prepare('SELECT COUNT(*) AS c FROM point_products').get().c === 0) {
    const ins = db.prepare('INSERT INTO point_products (name, points_cost, cash_value, img_url, stock, state) VALUES (?, ?, ?, ?, ?, 1)');
    ins.run('₹100 Cash Voucher', 500, 100, '/ossimg/dmfirst/tab/wheel.png', 999);
    ins.run('₹500 VIP Voucher', 2200, 500, '/ossimg/dmfirst/other/h5setting_20260831205223148v.png', 500);
    ins.run('₹1500 Grand Voucher', 6000, 1500, '/ossimg/dmfirst/gamelogo/G9/slots-777Diamonds.png', 200);
  }
  // Reference report data for the local demo account, editable in Database Admin.
  const reportOwner = db.prepare('SELECT user_id FROM users WHERE phone = ?').get('7900098754');
  if (reportOwner) {
    const summaries = [
      ['2026-11-28', 170, 91472, 245, 606102.47, 79, 18072],
      ['2026-10-03', 170, 91472, 245, 606102.47, 79, 18072],
      ['2026-10-01', 162, 90009, 335, 928191.68, 70, 27780],
      ['2026-09-29', 170, 65255, 236, 550823.59, 92, 20835],
      ['2026-09-26', 174, 85001, 246, 1232352.11, 82, 18090]
    ];
    const addSummary = db.prepare('INSERT OR IGNORE INTO team_daily_summaries (owner_user_id, report_date, recahrge_count, recahrge_amount_sum, bet_count_sum, bet_amount_sum, first_recahrge_count, first_recahrge_amount_sum) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    for (const row of summaries) addSummary.run(reportOwner.user_id, ...row);

    const records = [
      ['2026-11-28', 403715, 3, 4900, 35437.2, 17.36],
      ['2026-11-28', 205108, 2, 3600, 29880, 14.94],
      ['2026-11-28', 644993, 2, 5200, 42018.75, 21.01],
      ['2026-10-03', 403715, 3, 4900, 35437.2, 17.36],
      ['2026-10-03', 205108, 2, 3600, 29880, 14.94],
      ['2026-10-03', 644993, 2, 5200, 42018.75, 21.01],
      ['2026-10-01', 644993, 2, 4300, 42018.75, 21.01],
      ['2026-10-01', 283940, 3, 3700, 79686.5, 41.63],
      ['2026-10-01', 139225, 1, 2850, 32690, 16.35],
      ['2026-09-29', 283940, 3, 3700, 79686.5, 41.63],
      ['2026-09-29', 139225, 1, 2850, 32690, 16.35],
      ['2026-09-29', 205108, 2, 2400, 18650, 9.33],
      ['2026-09-26', 403715, 3, 4900, 35437.2, 17.36],
      ['2026-09-26', 139225, 1, 2850, 32690, 16.35],
      ['2026-09-26', 644993, 2, 4300, 42018.75, 21.01]
    ];
    const addRecord = db.prepare('INSERT INTO team_daily_records (owner_user_id, report_date, subordinate_uid, level, recharge_amount, bet_amount, commission_amount, search_time) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM team_daily_records WHERE owner_user_id = ? AND report_date = ? AND subordinate_uid = ?)');
    for (const [date, uid, level, deposit, bet, commission] of records) {
      addRecord.run(reportOwner.user_id, date, uid, level, deposit, bet, commission, date, reportOwner.user_id, date, uid);
    }
  }

}

function recordTransaction(db, { userId, typeId, typeName, amount, balanceAfter, orderNo = '', remark = '' }) {
  db.prepare(`
    INSERT INTO transactions (user_id, type_id, type_name, amount, balance_after, order_no, remark, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(userId, typeId, typeName, amount, balanceAfter, orderNo, remark, nowSeconds());
}

function adjustBalance(db, userId, delta, txInfo) {
  const user = db.prepare('SELECT balance FROM users WHERE user_id = ?').get(userId);
  if (!user) throw new Error('User not found');
  const nextBalance = Math.round((Number(user.balance) + Number(delta)) * 100) / 100;
  if (nextBalance < 0) throw new Error('Insufficient balance');
  db.prepare('UPDATE users SET balance = ?, updated_at = ? WHERE user_id = ?').run(nextBalance, nowSeconds(), userId);
  if (txInfo) {
    recordTransaction(db, {
      userId,
      typeId: txInfo.typeId || 9,
      typeName: txInfo.typeName || 'Adjustment',
      amount: delta,
      balanceAfter: nextBalance,
      orderNo: txInfo.orderNo || '',
      remark: txInfo.remark || ''
    });
  }
  return nextBalance;
}

module.exports = {
  getDb,
  closeDb,
  recordTransaction,
  adjustBalance
};
