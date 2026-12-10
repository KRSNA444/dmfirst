'use strict';

const crypto = require('node:crypto');
const { adjustBalance } = require('../db');
const { nowSeconds } = require('../utils/response');

const LOTTERY_TYPES = {
  wingo: [
    { typeID: 30, typeName: 'WinGo 30s', tabName: 'WinGo 30 Second', intervalM: 0.5, scope: '1|10|100|1000', sort: 5, betMultiple: '1|5|10|20|50|100', show: true },
    { typeID: 1, typeName: 'WinGo 1Min', tabName: 'WinGo 1Min', intervalM: 1, scope: '1|10|100|1000', sort: 4, betMultiple: '1|5|10|20|50|100', show: true },
    { typeID: 2, typeName: 'WinGo 3Min', tabName: 'WinGo 3Min', intervalM: 3, scope: '1|10|100|1000', sort: 3, betMultiple: '1|5|10|20|50|100', show: true },
    { typeID: 3, typeName: 'WinGo 5Min', tabName: 'WinGo 5Min', intervalM: 5, scope: '1|10|100|1000', sort: 2, betMultiple: '1|5|10|20|50|100', show: true },
    { typeID: 4, typeName: 'WinGo 10Min', tabName: 'WinGo 10Min', intervalM: 10, scope: '1|10|100|1000', sort: 1, betMultiple: '1|5|10|20|50|100', show: true }
  ],
  trx: [
    { typeID: 13, typeName: 'Trx WinGo 1Min', tabName: 'Trx 1Min', intervalM: 1, scope: '1|10|100|1000', sort: 4, betMultiple: '1|5|10|20|50|100', show: true },
    { typeID: 14, typeName: 'Trx WinGo 3Min', tabName: 'Trx 3Min', intervalM: 3, scope: '1|10|100|1000', sort: 3, betMultiple: '1|5|10|20|50|100', show: true },
    { typeID: 15, typeName: 'Trx WinGo 5Min', tabName: 'Trx 5Min', intervalM: 5, scope: '1|10|100|1000', sort: 2, betMultiple: '1|5|10|20|50|100', show: true },
    { typeID: 16, typeName: 'Trx WinGo 10Min', tabName: 'Trx 10Min', intervalM: 10, scope: '1|10|100|1000', sort: 1, betMultiple: '1|5|10|20|50|100', show: true }
  ],
  k3: [
    { typeID: 9, typeName: 'K3 1Min', tabName: 'K3 1Min', intervalM: 1, scope: '1|10|100|1000', sort: 4, betMultiple: '1|5|10|20|50|100', show: true },
    { typeID: 10, typeName: 'K3 3Min', tabName: 'K3 3Min', intervalM: 3, scope: '1|10|100|1000', sort: 3, betMultiple: '1|5|10|20|50|100', show: true },
    { typeID: 11, typeName: 'K3 5Min', tabName: 'K3 5Min', intervalM: 5, scope: '1|10|100|1000', sort: 2, betMultiple: '1|5|10|20|50|100', show: true },
    { typeID: 12, typeName: 'K3 10Min', tabName: 'K3 10Min', intervalM: 10, scope: '1|10|100|1000', sort: 1, betMultiple: '1|5|10|20|50|100', show: true }
  ],
  '5d': [
    { typeID: 5, typeName: '5D 1Min', tabName: '5D 1Min', intervalM: 1, scope: '1|10|100|1000', sort: 4, betMultiple: '1|5|10|20|50|100', show: true },
    { typeID: 6, typeName: '5D 3Min', tabName: '5D 3Min', intervalM: 3, scope: '1|10|100|1000', sort: 3, betMultiple: '1|5|10|20|50|100', show: true },
    { typeID: 7, typeName: '5D 5Min', tabName: '5D 5Min', intervalM: 5, scope: '1|10|100|1000', sort: 2, betMultiple: '1|5|10|20|50|100', show: true },
    { typeID: 8, typeName: '5D 10Min', tabName: '5D 10Min', intervalM: 10, scope: '1|10|100|1000', sort: 1, betMultiple: '1|5|10|20|50|100', show: true }
  ]
};

function findTypeConfig(group, typeId) {
  const list = LOTTERY_TYPES[group] || LOTTERY_TYPES.wingo;
  const num = Number(typeId);
  return list.find((t) => t.typeID === num) || list[0];
}

function wingoColorForNumber(n) {
  if (n === 0) return 'red,violet';
  if (n === 5) return 'green,violet';
  return n % 2 === 1 ? 'green' : 'red';
}

function generateResult(group, issueNumber) {
  const digest = crypto.createHash('sha256').update(`${group}:${issueNumber}`).digest();
  if (group === 'wingo' || group === 'trx') {
    const num = digest[0] % 10;
    const colour = wingoColorForNumber(num);
    const bigSmall = num >= 5 ? 'Big' : 'Small';
    const blockHash = digest.toString('hex').slice(0, 32);
    const blockNumber = 65000000 + (digest.readUInt32BE(0) % 900000);
    return {
      number: String(num),
      colour,
      bigSmall,
      premium: `${10000 + (digest.readUInt16BE(1) % 89999)}`,
      blockNumber,
      blockHash
    };
  }
  if (group === 'k3') {
    const d1 = (digest[0] % 6) + 1;
    const d2 = (digest[1] % 6) + 1;
    const d3 = (digest[2] % 6) + 1;
    const sum = d1 + d2 + d3;
    return {
      premium: `${d1}${d2}${d3}`,
      dice: [d1, d2, d3],
      sumCount: sum,
      bigSmall: sum >= 11 ? 'Big' : 'Small',
      oddEven: sum % 2 === 1 ? 'Odd' : 'Even'
    };
  }
  if (group === '5d') {
    const digits = [0, 1, 2, 3, 4].map((i) => digest[i] % 10);
    const sum = digits.reduce((a, b) => a + b, 0);
    return {
      premium: digits.join(','),
      digits,
      sumCount: sum,
      bigSmall: sum >= 23 ? 'Big' : 'Small',
      oddEven: sum % 2 === 1 ? 'Odd' : 'Even'
    };
  }
  if (group === 'binguo') {
    const d1 = (digest[0] % 6) + 1;
    const d2 = (digest[1] % 6) + 1;
    const d3 = (digest[2] % 6) + 1;
    return { number: `${d1},${d2},${d3}`, sumCount: d1 + d2 + d3 };
  }
  const num4d = String(digest.readUInt32BE(0) % 10000).padStart(4, '0');
  return { firstPrize: num4d, secondPrize: String(digest.readUInt32BE(4) % 10000).padStart(4, '0'), thirdPrize: String(digest.readUInt32BE(8) % 10000).padStart(4, '0') };
}

function getIssueMetaForTime(group, typeId, tsSeconds = nowSeconds()) {
  const cfg = findTypeConfig(group, typeId);
  const periodSec = Math.max(30, Math.round(cfg.intervalM * 60));
  const dateObj = new Date(tsSeconds * 1000);
  const yyyy = dateObj.getUTCFullYear();
  const mm = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dateObj.getUTCDate()).padStart(2, '0');
  const dayStart = Math.floor(Date.UTC(dateObj.getUTCFullYear(), dateObj.getUTCMonth(), dateObj.getUTCDate()) / 1000);
  const index = Math.floor((tsSeconds - dayStart) / periodSec) + 1;
  const startTime = dayStart + (index - 1) * periodSec;
  const endTime = startTime + periodSec;
  const issueNumber = `${yyyy}${mm}${dd}${String(cfg.typeID).padStart(2, '0')}${String(index).padStart(4, '0')}`;
  return {
    typeID: cfg.typeID,
    periodSec,
    issueNumber,
    startTime,
    endTime
  };
}

function ensureRecentHistory(db, group, typeId, count = 20) {
  const now = nowSeconds();
  const cfg = findTypeConfig(group, typeId);
  const periodSec = Math.max(30, Math.round(cfg.intervalM * 60));

  for (let i = count; i >= 1; i--) {
    const pastTs = now - i * periodSec;
    const meta = getIssueMetaForTime(group, cfg.typeID, pastTs);
    const existing = db
      .prepare('SELECT id FROM lottery_issues WHERE game_group = ? AND type_id = ? AND issue_number = ?')
      .get(group, cfg.typeID, meta.issueNumber);
    if (!existing) {
      const result = generateResult(group, meta.issueNumber);
      db.prepare(`
        INSERT OR IGNORE INTO lottery_issues
        (game_group, type_id, issue_number, start_time, end_time, status, result_json, block_number, block_hash, created_at)
        VALUES (?, ?, ?, ?, ?, 'settled', ?, ?, ?, ?)
      `).run(
        group,
        cfg.typeID,
        meta.issueNumber,
        meta.startTime,
        meta.endTime,
        JSON.stringify(result),
        result.blockNumber || 0,
        result.blockHash || '',
        meta.startTime
      );
    }
  }

  const current = getIssueMetaForTime(group, cfg.typeID, now);
  db.prepare(`
    INSERT OR IGNORE INTO lottery_issues
    (game_group, type_id, issue_number, start_time, end_time, status, result_json, block_number, block_hash, created_at)
    VALUES (?, ?, ?, ?, ?, 'open', '', 0, '', ?)
  `).run(group, cfg.typeID, current.issueNumber, current.startTime, current.endTime, now);

  return current;
}

function evaluateBetWin(group, bet, result) {
  const netStake = Math.max(0, Number(bet.amount) - Number(bet.fee || 0));
  const val = String(bet.select_value || '').trim();
  const sType = String(bet.select_type || '').toLowerCase();

  if (group === 'wingo' || group === 'trx') {
    const num = Number(result.number);
    const colors = String(result.colour).split(',');
    const bigSmall = num >= 5 ? 'Big' : 'Small';

    if (/^[0-9]$/.test(val) || sType === 'number') {
      return Number(val) === num ? Math.round(netStake * 9 * 100) / 100 : 0;
    }
    if (val.toLowerCase() === 'big' || val.toLowerCase() === 'small') {
      return val.toLowerCase() === bigSmall.toLowerCase() ? Math.round(netStake * 2 * 100) / 100 : 0;
    }
    const colorPick = val.toLowerCase();
    if (colorPick === 'violet' || colorPick === 'purple') {
      return colors.includes('violet') ? Math.round(netStake * 4.5 * 100) / 100 : 0;
    }
    if (colorPick === 'green' || colorPick === 'red') {
      if (!colors.includes(colorPick)) return 0;
      const mult = colors.includes('violet') ? 1.5 : 2;
      return Math.round(netStake * mult * 100) / 100;
    }
    return 0;
  }

  if (group === 'k3') {
    const sum = Number(result.sumCount);
    const pick = val.toLowerCase();
    if (pick === 'big') return sum >= 11 ? Math.round(netStake * 2 * 100) / 100 : 0;
    if (pick === 'small') return sum <= 10 ? Math.round(netStake * 2 * 100) / 100 : 0;
    if (pick === 'odd') return sum % 2 === 1 ? Math.round(netStake * 2 * 100) / 100 : 0;
    if (pick === 'even') return sum % 2 === 0 ? Math.round(netStake * 2 * 100) / 100 : 0;
    if (/^\d+$/.test(pick)) {
      const target = Number(pick);
      if (target === sum) return Math.round(netStake * 9 * 100) / 100;
    }
    return 0;
  }

  if (group === '5d') {
    const sum = Number(result.sumCount);
    const pick = val.toLowerCase();
    if (pick === 'big') return sum >= 23 ? Math.round(netStake * 2 * 100) / 100 : 0;
    if (pick === 'small') return sum < 23 ? Math.round(netStake * 2 * 100) / 100 : 0;
    if (pick === 'odd') return sum % 2 === 1 ? Math.round(netStake * 2 * 100) / 100 : 0;
    if (pick === 'even') return sum % 2 === 0 ? Math.round(netStake * 2 * 100) / 100 : 0;
    const digit = Number(result.digits?.[0] ?? -1);
    if (/^[0-9]$/.test(pick) && Number(pick) === digit) {
      return Math.round(netStake * 9 * 100) / 100;
    }
    return 0;
  }

  return 0;
}

function settleDueIssues(db) {
  const now = nowSeconds();
  const dueIssues = db
    .prepare(`SELECT * FROM lottery_issues WHERE status = 'open' AND end_time <= ?`)
    .all(now);

  for (const issue of dueIssues) {
    const result = generateResult(issue.game_group, issue.issue_number);
    const resultJson = JSON.stringify(result);
    db.prepare(`
      UPDATE lottery_issues
      SET status = 'settled', result_json = ?, block_number = ?, block_hash = ?
      WHERE id = ?
    `).run(resultJson, result.blockNumber || 0, result.blockHash || '', issue.id);

    const pendingBets = db
      .prepare(`SELECT * FROM lottery_bets WHERE game_group = ? AND type_id = ? AND issue_number = ? AND status = 'pending'`)
      .all(issue.game_group, issue.type_id, issue.issue_number);

    for (const bet of pendingBets) {
      const winAmount = evaluateBetWin(issue.game_group, bet, result);
      const nextStatus = winAmount > 0 ? 'win' : 'lose';
      db.prepare(`
        UPDATE lottery_bets
        SET status = ?, win_amount = ?, result_json = ?
        WHERE id = ?
      `).run(nextStatus, winAmount, resultJson, bet.id);

      if (winAmount > 0) {
        adjustBalance(db, bet.user_id, winAmount, {
          typeId: 4,
          typeName: 'Lottery Win',
          orderNo: bet.order_no,
          remark: `${issue.game_group.toUpperCase()} ${issue.issue_number} win`
        });
      }
    }
  }
}

function getCurrentIssue(db, group, typeId) {
  settleDueIssues(db);
  const current = ensureRecentHistory(db, group, typeId, 15);
  return {
    issueNumber: current.issueNumber,
    startTime: new Date(current.startTime * 1000).toISOString().replace('T', ' ').slice(0, 19),
    endTime: new Date(current.endTime * 1000).toISOString().replace('T', ' ').slice(0, 19),
    serviceTime: new Date(nowSeconds() * 1000).toISOString().replace('T', ' ').slice(0, 19),
    startTimestamp: current.startTime,
    endTimestamp: current.endTime,
    serviceTimestamp: nowSeconds(),
    typeID: current.typeID
  };
}

function getIssueHistory(db, group, typeId, pageNo = 1, pageSize = 10) {
  settleDueIssues(db);
  const cfg = findTypeConfig(group, typeId);
  ensureRecentHistory(db, group, cfg.typeID, Math.max(20, pageNo * pageSize));

  const totalCount = db
    .prepare(`SELECT COUNT(*) AS c FROM lottery_issues WHERE game_group = ? AND type_id = ? AND status = 'settled'`)
    .get(group, cfg.typeID).c;
  const offset = (Math.max(1, pageNo) - 1) * pageSize;
  const rows = db
    .prepare(`
      SELECT * FROM lottery_issues
      WHERE game_group = ? AND type_id = ? AND status = 'settled'
      ORDER BY end_time DESC
      LIMIT ? OFFSET ?
    `)
    .all(group, cfg.typeID, pageSize, offset);

  const list = rows.map((row) => {
    const parsed = row.result_json ? JSON.parse(row.result_json) : {};
    return {
      issueNumber: row.issue_number,
      number: parsed.number ?? '',
      colour: parsed.colour ?? '',
      premium: parsed.premium ?? '',
      sumCount: parsed.sumCount ?? 0,
      bigSmall: parsed.bigSmall ?? '',
      oddEven: parsed.oddEven ?? '',
      dice: parsed.dice ?? [],
      digits: parsed.digits ?? [],
      blockNumber: row.block_number || parsed.blockNumber || 0,
      blockHash: row.block_hash || parsed.blockHash || '',
      endTime: new Date(row.end_time * 1000).toISOString().replace('T', ' ').slice(0, 19)
    };
  });

  return {
    list,
    pageNo,
    totalPage: Math.max(1, Math.ceil(totalCount / pageSize)),
    totalCount
  };
}

function placeLotteryBet(db, user, group, payload) {
  settleDueIssues(db);
  const cfg = findTypeConfig(group, payload.typeId || payload.typeID);
  const current = ensureRecentHistory(db, group, cfg.typeID, 10);

  const issueNumber = payload.issuenumber || payload.issueNumber || current.issueNumber;
  const unitAmount = Number(payload.amount || 10);
  const betCount = Math.max(1, Number(payload.betCount || 1));
  const multiple = Math.max(1, Number(payload.multiple || payload.betMultiple || 1));
  const grossAmount = Math.round(unitAmount * betCount * multiple * 100) / 100;

  if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
    throw new Error('Invalid bet amount');
  }
  if (Number(user.balance) < grossAmount) {
    throw new Error('Insufficient balance');
  }

  const fee = Math.round(grossAmount * 0.02 * 100) / 100;
  const orderNo = `BET-${group.toUpperCase()}-${Date.now()}-${crypto.randomInt(1000, 9999)}`;
  const selectType = String(payload.selectType || payload.gameType || 'default');
  const selectValue = String(payload.selectCon || payload.selectValue || payload.betContent || 'Green');

  const nextBalance = adjustBalance(db, user.user_id, -grossAmount, {
    typeId: 3,
    typeName: 'Lottery Bet',
    orderNo,
    remark: `${cfg.typeName} #${issueNumber} (${selectValue})`
  });

  db.prepare(`
    UPDATE users
    SET total_bet = total_bet + ?, vip_exp = vip_exp + ?, updated_at = ?
    WHERE user_id = ?
  `).run(grossAmount, grossAmount, nowSeconds(), user.user_id);

  // Recalculate VIP level based on vip_exp
  const updatedUser = db.prepare('SELECT vip_exp, invited_by FROM users WHERE user_id = ?').get(user.user_id);
  const newVip = Math.min(10, Math.max(1, Math.floor(updatedUser.vip_exp / 2000) + 1));
  db.prepare('UPDATE users SET vip_level = ? WHERE user_id = ?').run(newVip, user.user_id);

  // Agent commission (2% to direct inviter)
  if (updatedUser.invited_by > 0) {
    const commission = Math.round(grossAmount * 0.02 * 100) / 100;
    db.prepare(`
      INSERT INTO commissions (user_id, from_user_id, level, bet_amount, commission_amount, settle_date, created_at)
      VALUES (?, ?, 1, ?, ?, ?, ?)
    `).run(updatedUser.invited_by, user.user_id, grossAmount, commission, new Date().toISOString().slice(0, 10), nowSeconds());
  }

  db.prepare(`
    INSERT INTO lottery_bets
    (order_no, user_id, game_group, type_id, issue_number, select_type, select_value, amount, bet_count, multiple, fee, win_amount, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending', ?)
  `).run(orderNo, user.user_id, group, cfg.typeID, issueNumber, selectType, selectValue, grossAmount, betCount, multiple, fee, nowSeconds());

  return {
    orderNumber: orderNo,
    issueNumber,
    amount: grossAmount,
    fee,
    balance: nextBalance
  };
}

function getMyLotteryBets(db, userId, group, typeId = null, pageNo = 1, pageSize = 10) {
  settleDueIssues(db);
  const where = typeId ? 'WHERE user_id = ? AND game_group = ? AND type_id = ?' : 'WHERE user_id = ? AND game_group = ?';
  const params = typeId ? [userId, group, Number(typeId)] : [userId, group];

  const totalCount = db.prepare(`SELECT COUNT(*) AS c FROM lottery_bets ${where}`).get(...params).c;
  const offset = (Math.max(1, pageNo) - 1) * pageSize;
  const rows = db
    .prepare(`SELECT * FROM lottery_bets ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
    .all(...params, pageSize, offset);

  const list = rows.map((r) => {
    const res = r.result_json ? JSON.parse(r.result_json) : {};
    return {
      orderNumber: r.order_no,
      issueNumber: r.issue_number,
      typeID: r.type_id,
      selectType: r.select_type,
      selectValue: r.select_value,
      amount: r.amount,
      realAmount: Math.round((r.amount - r.fee) * 100) / 100,
      fee: r.fee,
      winAmount: r.win_amount,
      profitAmount: r.status === 'win' ? Math.round((r.win_amount - r.amount) * 100) / 100 : -r.amount,
      state: r.status === 'pending' ? 0 : r.status === 'win' ? 1 : 2,
      statusText: r.status,
      number: res.number ?? '',
      colour: res.colour ?? '',
      premium: res.premium ?? '',
      addTime: new Date(r.created_at * 1000).toISOString().replace('T', ' ').slice(0, 19)
    };
  });

  return {
    list,
    pageNo,
    totalPage: Math.max(1, Math.ceil(totalCount / pageSize)),
    totalCount
  };
}

module.exports = {
  LOTTERY_TYPES,
  findTypeConfig,
  generateResult,
  getIssueMetaForTime,
  ensureRecentHistory,
  settleDueIssues,
  getCurrentIssue,
  getIssueHistory,
  placeLotteryBet,
  getMyLotteryBets
};
