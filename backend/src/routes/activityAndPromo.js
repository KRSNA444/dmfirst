'use strict';

const crypto = require('node:crypto');
const { adjustBalance } = require('../db');
const { apiOk, apiFail, nowSeconds } = require('../utils/response');
const { getSessionUser, requireAuth } = require('./auth');
const { getPromotionStats, getAgencyOverview } = require('../services/promotion');

const VIP_LEVELS = [
  { level: 1, name: 'VIP 1', minExp: 0, levelReward: 50, monthlyReward: 20, rebateRate: 0.005 },
  { level: 2, name: 'VIP 2', minExp: 2000, levelReward: 150, monthlyReward: 60, rebateRate: 0.008 },
  { level: 3, name: 'VIP 3', minExp: 5000, levelReward: 388, monthlyReward: 150, rebateRate: 0.01 },
  { level: 4, name: 'VIP 4', minExp: 15000, levelReward: 888, monthlyReward: 300, rebateRate: 0.012 },
  { level: 5, name: 'VIP 5', minExp: 50000, levelReward: 1888, monthlyReward: 800, rebateRate: 0.015 },
  { level: 6, name: 'VIP 6', minExp: 120000, levelReward: 3888, monthlyReward: 1500, rebateRate: 0.018 },
  { level: 7, name: 'VIP 7', minExp: 300000, levelReward: 8888, monthlyReward: 3500, rebateRate: 0.02 },
  { level: 8, name: 'VIP 8', minExp: 800000, levelReward: 18888, monthlyReward: 8000, rebateRate: 0.025 }
];

const SIGNIN_TIERS = [
  { day: 1, rechargeRequired: 0, rewardAmount: 10 },
  { day: 2, rechargeRequired: 0, rewardAmount: 20 },
  { day: 3, rechargeRequired: 100, rewardAmount: 50 },
  { day: 4, rechargeRequired: 200, rewardAmount: 80 },
  { day: 5, rechargeRequired: 500, rewardAmount: 150 },
  { day: 6, rechargeRequired: 1000, rewardAmount: 300 },
  { day: 7, rechargeRequired: 2000, rewardAmount: 688 }
];

const FIRST_RECHARGE_TIERS = [
  { taskId: 1, rechargeAmount: 200, rewardAmount: 38 },
  { taskId: 2, rechargeAmount: 500, rewardAmount: 88 },
  { taskId: 3, rechargeAmount: 1000, rewardAmount: 188 },
  { taskId: 4, rechargeAmount: 5000, rewardAmount: 688 }
];

function getSetting(db, key, fallback) {
  const row = db.prepare('SELECT value_json FROM kv_settings WHERE key = ?').get(key);
  if (!row) return fallback;
  try { return JSON.parse(row.value_json); } catch { return fallback; }
}

const WHEEL_PRIZES = [
  { id: 1, name: '₹18 Bonus', amount: 18 },
  { id: 2, name: '₹58 Bonus', amount: 58 },
  { id: 3, name: '₹128 Bonus', amount: 128 },
  { id: 4, name: '₹288 Bonus', amount: 288 },
  { id: 5, name: '₹500 Grand', amount: 500 },
  { id: 6, name: '₹8 Bonus', amount: 8 }
];

function handleActivityAndPromoRoutes(endpoint, req, res, db, body, baseOrigin) {
  const now = nowSeconds();
  const todayStr = new Date().toISOString().slice(0, 10);

  switch (endpoint) {
    case '/GetActiveSetting': {
      const ctx = getSessionUser(req, db, body);
      return apiOk(res, {
        isTaskState: '1',
        isOpenJackpotReward: '1',
        isOpenWashCode: '1',
        isOpenActivityAward: '1',
        unJackpotCount: 0,
        unWeeklyAwardCount: 1,
        isFinishUserGuidelines: false,
        isFirstUserDayRequest: false,
        newbieGiftPackCount: 1,
        isOpenChampion: 1,
        todayRewards: 0,
        totalRewards: 0,
        newMemberGiftPackageSwitch: '1',
        activityRedDot: {
          activityAwardCount: ctx ? 1 : 0,
          invitationBonusCount: 0,
          bettingRebateCount: ctx ? 1 : 0,
          superJackpotCount: 0,
          firstGiftCount: 0,
          invitedWheelCount: 1,
          attendanceBonusCount: 1,
          totalCount: ctx ? 4 : 0
        }
      });
    }

    case '/GetActivityList': {
      return apiOk(res, [
        {
          id: 1,
          bannerTitle: 'First Deposit Bonus up to ₹688',
          bannerUrl: `${baseOrigin}/ossimg/dmfirst/banner/Banner_2026091313014259s9.png`,
          jumpLink: '/activity/FirstRecharge'
        },
        {
          id: 2,
          bannerTitle: '7-Day Consecutive Sign-In Rewards',
          bannerUrl: `${baseOrigin}/ossimg/dmfirst/banner/Banner_20260913130127tume.png`,
          jumpLink: '/activity/DailySignIn'
        },
        {
          id: 3,
          bannerTitle: 'Lucky Turntable & Gift Code Drops',
          bannerUrl: `${baseOrigin}/ossimg/dmfirst/banner/Banner_202609131301132qwx.png`,
          jumpLink: '/activity/Turntable'
        }
      ]);
    }

    case '/GetActivityDetails': {
      return apiOk(res, {
        id: Number(body.id || 1),
        title: 'DmFirst Official Event',
        content: 'Complete deposits, daily check-ins, or gameplay tasks to claim instant wallet rewards.'
      });
    }

    case '/GetContinuousSignInRecharges':
    case '/GetContinuousSinInList': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const checkins = db
        .prepare('SELECT * FROM activity_checkins WHERE user_id = ? ORDER BY checkin_date DESC LIMIT 7')
        .all(ctx.user.user_id);
      const checkedToday = checkins.some((c) => c.checkin_date === todayStr);
      const streak = checkins.length;
      return apiOk(res, {
        isCheckedToday: checkedToday,
        consecutiveDays: streak,
        tiers: SIGNIN_TIERS.map((t) => ({
          ...t,
          claimed: t.day <= streak
        }))
      });
    }

    case '/SetContinuousSinIn': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const existing = db
        .prepare('SELECT id FROM activity_checkins WHERE user_id = ? AND checkin_date = ?')
        .get(ctx.user.user_id, todayStr);
      if (existing) {
        return apiFail(res, 'Already checked in today', 1, 1);
      }
      const totalDays = db.prepare('SELECT COUNT(*) AS c FROM activity_checkins WHERE user_id = ?').get(ctx.user.user_id).c;
      const nextDay = (totalDays % 7) + 1;
      const tier = SIGNIN_TIERS.find((t) => t.day === nextDay) || SIGNIN_TIERS[0];
      db.prepare(`
        INSERT INTO activity_checkins (user_id, checkin_date, consecutive_days, reward_amount, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(ctx.user.user_id, todayStr, nextDay, tier.rewardAmount, now);
      const balance = adjustBalance(db, ctx.user.user_id, tier.rewardAmount, {
        typeId: 5,
        typeName: 'Daily Sign-In',
        orderNo: `SIGN-${todayStr}-${ctx.user.user_id}`,
        remark: `Day ${nextDay} check-in reward`
      });
      return apiOk(res, { day: nextDay, rewardAmount: tier.rewardAmount, balance }, `Checked in! Received ₹${tier.rewardAmount}`);
    }

    case '/GetFirstRechargeList': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const claims = db
        .prepare(`SELECT claim_key FROM activity_claims WHERE user_id = ? AND claim_key LIKE 'first_recharge_%'`)
        .all(ctx.user.user_id)
        .map((r) => r.claim_key);
      return apiOk(
        res,
        FIRST_RECHARGE_TIERS.map((t) => {
          const isClaimed = claims.includes(`first_recharge_${t.taskId}`);
          const canReceive = !isClaimed && Number(ctx.user.total_recharge) >= t.rechargeAmount;
          return {
            ...t,
            isClaimed,
            canReceive,
            status: isClaimed ? 2 : canReceive ? 1 : 0
          };
        })
      );
    }

    case '/ReceiveFirstRechargeReward': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const taskId = Number(body.taskId || 1);
      const tier = FIRST_RECHARGE_TIERS.find((t) => t.taskId === taskId);
      if (!tier) return apiFail(res, 'Reward tier not found', 1, 1);
      const key = `first_recharge_${taskId}`;
      const claimed = db.prepare('SELECT id FROM activity_claims WHERE user_id = ? AND claim_key = ?').get(ctx.user.user_id, key);
      if (claimed) return apiFail(res, 'Reward already claimed', 1, 1);
      if (Number(ctx.user.total_recharge) < tier.rechargeAmount) {
        return apiFail(res, `Requires ₹${tier.rechargeAmount} cumulative deposit`, 1, 1);
      }
      db.prepare('INSERT INTO activity_claims (user_id, claim_key, amount, created_at) VALUES (?, ?, ?, ?)')
        .run(ctx.user.user_id, key, tier.rewardAmount, now);
      const balance = adjustBalance(db, ctx.user.user_id, tier.rewardAmount, {
        typeId: 5,
        typeName: 'First Deposit Bonus',
        orderNo: `FR-${taskId}-${ctx.user.user_id}`,
        remark: `First recharge tier ${taskId} bonus`
      });
      return apiOk(res, { rewardAmount: tier.rewardAmount, balance }, 'Bonus claimed');
    }

    case '/ConversionRedpage': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const code = String(body.giftCode || body.code || '').trim().toUpperCase();
      if (!code) return apiFail(res, 'Please enter a gift code', 1, 1);
      const gift = db.prepare('SELECT * FROM gift_codes WHERE code = ? AND state = 1 AND expires_at > ?').get(code, now);
      if (!gift) return apiFail(res, 'Invalid or expired gift code', 1, 1);
      if (gift.used_count >= gift.max_uses) return apiFail(res, 'Gift code usage limit reached', 1, 1);
      const already = db.prepare('SELECT id FROM gift_redemptions WHERE user_id = ? AND code = ?').get(ctx.user.user_id, code);
      if (already) return apiFail(res, 'You already redeemed this code', 1, 1);

      db.prepare('INSERT INTO gift_redemptions (user_id, code, amount, created_at) VALUES (?, ?, ?, ?)')
        .run(ctx.user.user_id, code, gift.reward_amount, now);
      db.prepare('UPDATE gift_codes SET used_count = used_count + 1 WHERE code = ?').run(code);
      const balance = adjustBalance(db, ctx.user.user_id, gift.reward_amount, {
        typeId: 5,
        typeName: 'Gift Code',
        orderNo: `GIFT-${code}-${ctx.user.user_id}`,
        remark: `Redeemed gift code ${code}`
      });
      return apiOk(res, { code, amount: gift.reward_amount, balance }, `Redeemed ₹${gift.reward_amount}!`);
    }

    case '/GetRedpagePageList': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const rows = db.prepare('SELECT * FROM gift_redemptions WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').all(ctx.user.user_id);
      return apiOk(res, {
        list: rows.map((r) => ({
          code: r.code,
          amount: r.amount,
          addTime: new Date(r.created_at * 1000).toISOString().replace('T', ' ').slice(0, 19)
        }))
      });
    }

    // --- Turntable / Invited Wheel ---
    case '/GetTurnTableUserRotateNum':
    case '/GetTurnTableInfo':
    case '/GetInvitedWheelInfo': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const spinsToday = db
        .prepare(`SELECT COUNT(*) AS c FROM turntable_records WHERE user_id = ? AND created_at > ?`)
        .get(ctx.user.user_id, now - 86400).c;
      const remaining = Math.max(0, 3 - spinsToday);
      return apiOk(res, {
        rotateNum: remaining,
        spinsRemaining: remaining,
        prizes: WHEEL_PRIZES,
        totalPrizeAmount: 500
      });
    }

    case '/TurnTableDraw':
    case '/SpinInvitedWheel': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const spinsToday = db
        .prepare(`SELECT COUNT(*) AS c FROM turntable_records WHERE user_id = ? AND created_at > ?`)
        .get(ctx.user.user_id, now - 86400).c;
      if (spinsToday >= 3) {
        return apiFail(res, 'Daily free spin limit reached (3/day)', 1, 1);
      }
      const prize = WHEEL_PRIZES[crypto.randomInt(0, WHEEL_PRIZES.length)];
      db.prepare('INSERT INTO turntable_records (user_id, wheel_type, prize_name, prize_amount, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(ctx.user.user_id, endpoint === '/SpinInvitedWheel' ? 'invited' : 'big', prize.name, prize.amount, now);
      const balance = adjustBalance(db, ctx.user.user_id, prize.amount, {
        typeId: 5,
        typeName: 'Turntable Prize',
        orderNo: `SPIN-${Date.now()}`,
        remark: `Won ${prize.name} on Lucky Turntable`
      });
      return apiOk(res, {
        prizeId: prize.id,
        prizeName: prize.name,
        prizeAmount: prize.amount,
        spinsRemaining: Math.max(0, 2 - spinsToday),
        balance
      }, `Congratulations! Won ${prize.name}`);
    }

    case '/GetTurnTableRecord':
    case '/GetUserInvitedWheelWithdrawList': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const rows = db.prepare('SELECT * FROM turntable_records WHERE user_id = ? ORDER BY created_at DESC LIMIT 20').all(ctx.user.user_id);
      return apiOk(res, {
        list: rows.map((r) => ({
          prizeName: r.prize_name,
          prizeAmount: r.prize_amount,
          addTime: new Date(r.created_at * 1000).toISOString().replace('T', ' ').slice(0, 19)
        }))
      });
    }

    // --- VIP ---
    case '/GetVipUsers':
    case '/GetVipUserLevelDetail': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const current = VIP_LEVELS.find((v) => v.level === ctx.user.vip_level) || VIP_LEVELS[0];
      const next = VIP_LEVELS.find((v) => v.level === ctx.user.vip_level + 1) || null;
      return apiOk(res, {
        vipLevel: ctx.user.vip_level,
        vipExp: ctx.user.vip_exp,
        nextLevelExp: next ? next.minExp : current.minExp,
        rebateRate: current.rebateRate,
        levels: VIP_LEVELS
      });
    }

    case '/GetListVipLevel':
    case '/GetAllVipLevelList':
      return apiOk(res, VIP_LEVELS);

    case '/GetListVipUserRewards': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const claims = db
        .prepare(`SELECT claim_key FROM activity_claims WHERE user_id = ? AND claim_key LIKE 'vip_%'`)
        .all(ctx.user.user_id)
        .map((r) => r.claim_key);
      return apiOk(
        res,
        VIP_LEVELS.map((v) => {
          const key = `vip_level_${v.level}`;
          const claimed = claims.includes(key);
          return {
            level: v.level,
            rewardAmount: v.levelReward,
            unlocked: ctx.user.vip_level >= v.level,
            claimed
          };
        })
      );
    }

    case '/AddReceiveAward': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const level = Number(body.vipLevel || body.level || ctx.user.vip_level);
      const v = VIP_LEVELS.find((x) => x.level === level);
      if (!v) return apiFail(res, 'VIP level not found', 1, 1);
      if (ctx.user.vip_level < level) return apiFail(res, 'VIP level not yet unlocked', 1, 1);
      const key = `vip_level_${level}`;
      const exists = db.prepare('SELECT id FROM activity_claims WHERE user_id = ? AND claim_key = ?').get(ctx.user.user_id, key);
      if (exists) return apiFail(res, 'VIP reward already claimed', 1, 1);
      db.prepare('INSERT INTO activity_claims (user_id, claim_key, amount, created_at) VALUES (?, ?, ?, ?)')
        .run(ctx.user.user_id, key, v.levelReward, now);
      const balance = adjustBalance(db, ctx.user.user_id, v.levelReward, {
        typeId: 5,
        typeName: 'VIP Level Reward',
        orderNo: `VIP-${level}-${ctx.user.user_id}`,
        remark: `VIP ${level} upgrade reward`
      });
      return apiOk(res, { level, rewardAmount: v.levelReward, balance }, `Claimed VIP ${level} bonus ₹${v.levelReward}`);
    }

    case '/GetPageListVipUserRecord': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const rows = db
        .prepare(`SELECT * FROM activity_claims WHERE user_id = ? AND claim_key LIKE 'vip_%' ORDER BY created_at DESC`)
        .all(ctx.user.user_id);
      return apiOk(res, { list: rows });
    }

    // --- CodeWash / Rebate ---
    case '/GetCodeWashAmount': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const claimedBet = db
        .prepare('SELECT COALESCE(SUM(bet_amount), 0) AS s FROM code_wash_records WHERE user_id = ?')
        .get(ctx.user.user_id).s;
      const eligibleBet = Math.max(0, Number(ctx.user.total_bet || 0) - claimedBet);
      const rate = (VIP_LEVELS.find((v) => v.level === ctx.user.vip_level) || VIP_LEVELS[0]).rebateRate;
      const rebateAmount = Math.round(eligibleBet * rate * 100) / 100;
      return apiOk(res, {
        codeWashAmount: rebateAmount,
        eligibleBetAmount: eligibleBet,
        rebateRate: rate
      });
    }

    case '/AddCodeWashRecord': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const claimedBet = db
        .prepare('SELECT COALESCE(SUM(bet_amount), 0) AS s FROM code_wash_records WHERE user_id = ?')
        .get(ctx.user.user_id).s;
      const eligibleBet = Math.max(0, Number(ctx.user.total_bet || 0) - claimedBet);
      const rate = (VIP_LEVELS.find((v) => v.level === ctx.user.vip_level) || VIP_LEVELS[0]).rebateRate;
      const rebateAmount = Math.round(eligibleBet * rate * 100) / 100;
      if (rebateAmount <= 0) return apiFail(res, 'No rebate available to claim yet', 1, 1);
      db.prepare('INSERT INTO code_wash_records (user_id, category_name, bet_amount, rebate_rate, rebate_amount, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(ctx.user.user_id, 'All Games', eligibleBet, rate, rebateAmount, now);
      const balance = adjustBalance(db, ctx.user.user_id, rebateAmount, {
        typeId: 5,
        typeName: 'Betting Rebate',
        orderNo: `CW-${Date.now()}`,
        remark: `Betting rebate (${(rate * 100).toFixed(2)}%)`
      });
      return apiOk(res, { rebateAmount, balance }, `Claimed ₹${rebateAmount} rebate`);
    }

    case '/GetCodeWashRecordList': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const rows = db.prepare('SELECT * FROM code_wash_records WHERE user_id = ? ORDER BY created_at DESC LIMIT 20').all(ctx.user.user_id);
      return apiOk(res, { list: rows });
    }

    case '/GetCodeWashRule':
      return apiOk(res, VIP_LEVELS.map((v) => ({ vipLevel: v.level, ratePercent: (v.rebateRate * 100).toFixed(2) + '%' })));

    // --- Promotion / Agency ---
    case '/NewPromotion':
    case '/PromotionMytem': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const directCount = db.prepare('SELECT COUNT(*) AS c FROM users WHERE invited_by = ?').get(ctx.user.user_id).c;
      const commRow = db
        .prepare('SELECT COALESCE(SUM(commission_amount), 0) AS total, COALESCE(SUM(bet_amount), 0) AS teamBet FROM commissions WHERE user_id = ?')
        .get(ctx.user.user_id);
      const yesterdayComm = db
        .prepare('SELECT COALESCE(SUM(commission_amount), 0) AS s FROM commissions WHERE user_id = ? AND created_at > ?')
        .get(ctx.user.user_id, now - 86400).s;

      const promotionStats = getPromotionStats(db, ctx.user.user_id, now);
      return apiOk(res, {
        inviteCode: ctx.user.invite_code,
        shareUrl: `${baseOrigin}/register?invitationCode=${ctx.user.invite_code}`,
        promotionStats,
        agencyOverview: getAgencyOverview(db, ctx.user.user_id, now),
        yesterdayCommission: yesterdayComm,
        totalCommission: commRow.total,
        directSubordinates: directCount,
        teamSubordinates: directCount,
        teamBetAmount: commRow.teamBet
      });
    }

    case '/GetUrlAddress': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      return apiOk(res, {
        inviteCode: ctx.user.invite_code,
        url: `${baseOrigin}/register?invitationCode=${ctx.user.invite_code}`
      });
    }

    case '/GetCommissionDetails':
    case '/GetPromotionRecord':
    case '/GetPartnerRewardsDeatilList': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const rows = db
        .prepare(`
          SELECT c.*, u.nickname, u.user_id AS sub_uid
          FROM commissions c
          LEFT JOIN users u ON u.user_id = c.from_user_id
          WHERE c.user_id = ?
          ORDER BY c.created_at DESC LIMIT 30
        `)
        .all(ctx.user.user_id);
      return apiOk(res, {
        list: rows.map((r) => ({
          uid: r.sub_uid,
          nickName: r.nickname || `User${r.from_user_id}`,
          level: r.level,
          betAmount: r.bet_amount,
          commissionAmount: r.commission_amount,
          settleDate: r.settle_date
        }))
      });
    }

    case '/TeamDayReport': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const rawDay = String(body.day || '').trim();
      const reportDate = /^\d{4}-\d{2}-\d{2}/.test(rawDay)
        ? rawDay.slice(0, 10)
        : new Date((now - 86400) * 1000).toISOString().slice(0, 10);
      const level = Number.isFinite(Number(body.lv)) ? Number(body.lv) : -1;
      const requestedUid = body.userId === null || body.userId === undefined || body.userId === ''
        ? null
        : Number(body.userId);
      if (requestedUid !== null && (!Number.isSafeInteger(requestedUid) || requestedUid <= 0)) {
        return apiFail(res, 'Invalid subordinate UID', 1, 1);
      }
      const pageNo = Math.max(1, Math.trunc(Number(body.pageNo || 1)));
      const pageSize = Math.min(100, Math.max(1, Math.trunc(Number(body.pageSize || 10))));
      const summary = db.prepare(`
        SELECT recahrge_count AS recahrgeCount,
               recahrge_amount_sum AS recahrgeAmountSum,
               bet_count_sum AS betCountSum,
               bet_amount_sum AS betAmountSum,
               first_recahrge_count AS firstRecahrgeCount,
               first_recahrge_amount_sum AS firstRecahrgeAmountSum
        FROM team_daily_summaries WHERE owner_user_id = ? AND report_date = ?
      `).get(ctx.user.user_id, reportDate) || {
        recahrgeCount: 0,
        recahrgeAmountSum: 0,
        betCountSum: 0,
        betAmountSum: 0,
        firstRecahrgeCount: 0,
        firstRecahrgeAmountSum: 0
      };
      const filterSql = 'owner_user_id = ? AND report_date = ? AND (? = -1 OR level = ?) AND (? IS NULL OR subordinate_uid = ?)';
      const filterValues = [ctx.user.user_id, reportDate, level, level, requestedUid, requestedUid];
      const totalCount = db.prepare(`SELECT COUNT(*) AS count FROM team_daily_records WHERE ${filterSql}`)
        .get(...filterValues).count;
      const list = db.prepare(`
        SELECT subordinate_uid AS userID, level AS lv,
               recharge_amount AS rechargeAmount, bet_amount AS lotteryAmount,
               commission_amount AS rebateAmount, search_time AS searchTime
        FROM team_daily_records WHERE ${filterSql}
        ORDER BY id ASC LIMIT ? OFFSET ?
      `).all(...filterValues, pageSize, (pageNo - 1) * pageSize);
      return apiOk(res, {
        data: summary,
        list,
        pageNo,
        pageSize,
        totalCount,
        totalPage: Math.ceil(totalCount / pageSize)
      });
    }

    case '/GetTotalRebateRules':
    case '/PromotionTutorial':
      return apiOk(res, getSetting(db, 'agency_rebate_rules', [
        { level: 1, rate: '2.0%', desc: 'Direct subordinate betting rebate' },
        { level: 2, rate: '0.8%', desc: 'Tier-2 subordinate betting rebate' },
        { level: 3, rate: '0.3%', desc: 'Tier-3 subordinate betting rebate' }
      ]));

    case '/GetPartnerRewards': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const directCount = db.prepare('SELECT COUNT(*) AS c FROM users WHERE invited_by = ?').get(ctx.user.user_id).c;
      const rewardPerInvite = Number(getSetting(db, 'partner_reward_per_invite', 50)) || 0;
      return apiOk(res, { invitedCount: directCount, rewardPerInvite, totalEarned: directCount * rewardPerInvite });
    }

    // --- Point Mall / Daily / Weekly / Misc ---
    case '/GetPointMallState':
      return apiOk(res, { isOpen: true });

    case '/GetProductList': {
      const products = db.prepare('SELECT * FROM point_products WHERE state = 1').all();
      return apiOk(res, {
        list: products.map((p) => ({
          ...p,
          imgUrl: `${baseOrigin}${p.img_url}`
        }))
      });
    }

    case '/SetProductOrder': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const pid = Number(body.productId || body.id || 0);
      const product = db.prepare('SELECT * FROM point_products WHERE id = ?').get(pid);
      if (!product) return apiFail(res, 'Product not found', 1, 1);
      if (ctx.user.integral < product.points_cost) return apiFail(res, 'Insufficient points', 1, 1);
      db.prepare('UPDATE users SET integral = integral - ?, updated_at = ? WHERE user_id = ?')
        .run(product.points_cost, now, ctx.user.user_id);
      const orderNo = `PM${Date.now()}`;
      db.prepare('INSERT INTO point_orders (order_no, user_id, product_id, product_name, points_cost, status, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)')
        .run(orderNo, ctx.user.user_id, product.id, product.name, product.points_cost, now);
      if (product.cash_value > 0) {
        adjustBalance(db, ctx.user.user_id, product.cash_value, {
          typeId: 5,
          typeName: 'Point Mall Exchange',
          orderNo,
          remark: `Exchanged ${product.name}`
        });
      }
      return apiOk(res, { orderNo });
    }

    case '/GetProductOrderList': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const rows = db.prepare('SELECT * FROM point_orders WHERE user_id = ? ORDER BY created_at DESC').all(ctx.user.user_id);
      return apiOk(res, { list: rows });
    }

    case '/GetTaskList':
    case '/GetDailyAwardList':
    case '/GetWeeklyAwardList': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const tasks = [
        { taskId: 101, title: 'Place 1 Lottery Bet', target: 1, progress: ctx.user.total_bet > 0 ? 1 : 0, rewardAmount: 18 },
        { taskId: 102, title: 'Bet ₹500 Total Today', target: 500, progress: Math.min(500, ctx.user.total_bet), rewardAmount: 58 },
        { taskId: 103, title: 'Complete 1 Deposit', target: 1, progress: ctx.user.recharge_times > 0 ? 1 : 0, rewardAmount: 88 }
      ];
      return apiOk(res, tasks);
    }

    case '/SetTaskOrder':
    case '/ReceiveDailyAward':
    case '/ReceiveWeeklyAward':
    case '/ReceiveAward': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const taskId = Number(body.taskId || 101);
      const key = `task_${taskId}_${todayStr}`;
      const exists = db.prepare('SELECT id FROM activity_claims WHERE user_id = ? AND claim_key = ?').get(ctx.user.user_id, key);
      if (exists) return apiFail(res, 'Task reward already claimed today', 1, 1);
      const reward = taskId === 103 ? 88 : taskId === 102 ? 58 : 18;
      db.prepare('INSERT INTO activity_claims (user_id, claim_key, amount, created_at) VALUES (?, ?, ?, ?)')
        .run(ctx.user.user_id, key, reward, now);
      const balance = adjustBalance(db, ctx.user.user_id, reward, {
        typeId: 5,
        typeName: 'Task Reward',
        orderNo: `TSK-${taskId}-${now}`,
        remark: `Daily task #${taskId} reward`
      });
      return apiOk(res, { rewardAmount: reward, balance }, `Claimed ₹${reward}`);
    }

    case '/GetDailyAwardCount':
      return apiOk(res, { count: 1 });

    case '/SaveUserGuidelines':
    case '/SaveUserDayRequest':
    case '/GetActivityCenterTabSort':
    case '/GetCurrentCoupon':
    case '/GetCurrentUnReceivedCoupon':
    case '/GetRechargeCategoryUsableCoupon':
    case '/GetProxyUserInvitationCoupon':
    case '/GetUserMaxGiftRate':
    case '/GetRewardCenterList':
    case '/GetTreasureChestPopupItems':
    case '/GetChampionTaskList':
    case '/GetMyChampionTaskList':
    case '/GetPeriodCardInfo':
    case '/GetMyPeriodCardRecords':
    case '/GetNewbieGiftPackage':
    case '/GetGiftPackUserRewardRecord':
      return apiOk(res, []);

    case '/UploadImage':
    case '/UploadVideo':
      return apiOk(res, { url: `${baseOrigin}/ossimg/dmfirst/other/h5setting_20260831205223148v.png` });

    default:
      return undefined;
  }
}

module.exports = {
  handleActivityAndPromoRoutes
};
