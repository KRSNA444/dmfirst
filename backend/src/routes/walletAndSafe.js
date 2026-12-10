'use strict';

const crypto = require('node:crypto');
const { adjustBalance } = require('../db');
const { apiOk, apiFail, sendJson, nowSeconds } = require('../utils/response');
const { requireAuth } = require('./auth');

const PAY_TYPES = [
  { payID: 2, payName: 'UPI-QR', paySysName: 'UPI', minRecharge: 100, maxRecharge: 50000, bonusRate: 0.02 },
  { payID: 1, payName: 'Bank Transfer', paySysName: 'Bank', minRecharge: 200, maxRecharge: 100000, bonusRate: 0.01 },
  { payID: 3, payName: 'USDT-TRC20', paySysName: 'USDT', minRecharge: 10, maxRecharge: 10000, bonusRate: 0.03 },
  { payID: 18, payName: 'E-Wallet', paySysName: 'Wallet', minRecharge: 100, maxRecharge: 50000, bonusRate: 0.01 }
];

const WITHDRAW_TYPES = [
  { typeID: 1, name: 'Bank Card', minAmount: 100, maxAmount: 100000, feeRate: 0 },
  { typeID: 2, name: 'UPI', minAmount: 100, maxAmount: 50000, feeRate: 0 },
  { typeID: 3, name: 'USDT', minAmount: 10, maxAmount: 50000, feeRate: 0 }
];

const BANKS = [
  { bankID: 1, bankName: 'HDFC Bank', bankCode: 'HDFC' },
  { bankID: 2, bankName: 'ICICI Bank', bankCode: 'ICICI' },
  { bankID: 3, bankName: 'State Bank of India', bankCode: 'SBI' },
  { bankID: 4, bankName: 'Axis Bank', bankCode: 'AXIS' },
  { bankID: 5, bankName: 'Kotak Mahindra Bank', bankCode: 'KOTAK' },
  { bankID: 6, bankName: 'Yes Bank', bankCode: 'YES' }
];

function handleWalletRoutes(endpoint, req, res, db, body, baseOrigin) {
  const now = nowSeconds();

  switch (endpoint) {
    case '/GetBalance':
    case '/RecoverBalance':
    case '/RecoverSaasBalance': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      return apiOk(res, {
        amount: Number(ctx.user.balance || 0),
        safeAmount: Number(ctx.user.safe_balance || 0),
        integral: Number(ctx.user.integral || 0)
      });
    }

    case '/GetAllwallets':
    case '/GetSaasAllwallets':
    case '/GetARGameAndPlatWallets': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const bal = Number(ctx.user.balance || 0);
      return apiOk(res, {
        totalBalance: bal,
        thidGameBalanceList: [
          { vendorCode: 'Lottery', vendorName: 'Lottery Wallet', balance: bal },
          { vendorCode: 'JILI', vendorName: 'JILI Slots', balance: 0 },
          { vendorCode: 'PG', vendorName: 'PG Soft', balance: 0 },
          { vendorCode: 'SPRIBE', vendorName: 'Spribe Mini', balance: 0 },
          { vendorCode: 'Evolution', vendorName: 'Evolution Live', balance: 0 }
        ]
      });
    }

    case '/GetBalanceByARGame':
    case '/NotifyARGameRecover':
    case '/Transfer': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      return apiOk(res, { amount: Number(ctx.user.balance || 0), recovered: true });
    }

    case '/GetPayTypeName': {
      return apiOk(res, { typelist: PAY_TYPES });
    }

    case '/GetRechargeTypes':
    case '/GetLocalRechargeTypes': {
      const payTypeId = Number(body.payTypeId || body.payID || 2);
      const pt = PAY_TYPES.find((p) => p.payID === payTypeId) || PAY_TYPES[0];
      return apiOk(res, [
        {
          channelId: pt.payID * 100 + 1,
          channelName: `${pt.payName} Instant`,
          minRecharge: pt.minRecharge,
          maxRecharge: pt.maxRecharge,
          quickAmounts: [100, 300, 500, 1000, 3000, 5000, 10000],
          bonusRate: pt.bonusRate
        },
        {
          channelId: pt.payID * 100 + 2,
          channelName: `${pt.payName} Express`,
          minRecharge: pt.minRecharge,
          maxRecharge: pt.maxRecharge,
          quickAmounts: [200, 500, 1000, 2000, 5000, 20000],
          bonusRate: pt.bonusRate
        }
      ]);
    }

    case '/UpRechargesBankOrder':
    case '/CreateLocalRechargeOrderV3':
    case '/CreateThirdRechargeOrderV3': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const amount = Number(body.amount || 0);
      if (!Number.isFinite(amount) || amount <= 0) {
        return apiFail(res, 'Please enter a valid recharge amount', 1, 1);
      }
      const payTypeId = Number(body.payTypeId || body.payID || 2);
      const pt = PAY_TYPES.find((p) => p.payID === payTypeId) || PAY_TYPES[0];
      const bonus = Math.round(amount * pt.bonusRate * 100) / 100;
      const orderNo = `RC${Date.now()}${crypto.randomInt(100, 999)}`;
      const autoComplete = body.instant !== false;
      const status = autoComplete ? 1 : 0;

      db.prepare(`
        INSERT INTO recharge_orders (order_no, user_id, pay_type_id, pay_name, channel_name, amount, bonus_amount, status, utr, pay_url, created_at, completed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        orderNo,
        ctx.user.user_id,
        pt.payID,
        pt.payName,
        String(body.channelName || `${pt.payName} Instant`),
        amount,
        bonus,
        status,
        String(body.utr || ''),
        `${baseOrigin}/wallet/RechargeHistory`,
        now,
        autoComplete ? now : 0
      );

      let nextBalance = Number(ctx.user.balance);
      if (autoComplete) {
        nextBalance = adjustBalance(db, ctx.user.user_id, amount + bonus, {
          typeId: 1,
          typeName: 'Deposit',
          orderNo,
          remark: `${pt.payName} deposit (+${bonus} bonus)`
        });
        db.prepare(`
          UPDATE users SET total_recharge = total_recharge + ?, recharge_times = recharge_times + 1, updated_at = ?
          WHERE user_id = ?
        `).run(amount, now, ctx.user.user_id);
      }

      return apiOk(res, {
        orderNo,
        amount,
        bonusAmount: bonus,
        status,
        balance: nextBalance,
        payUrl: `${baseOrigin}/wallet/RechargeHistory`
      }, autoComplete ? 'Deposit credited to wallet' : 'Recharge order created');
    }

    case '/SubmitLocalRechargeCompletedV3':
    case '/ArUpiSubmitUtr': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const orderNo = String(body.orderNo || '');
      const order = db.prepare('SELECT * FROM recharge_orders WHERE order_no = ? AND user_id = ?').get(orderNo, ctx.user.user_id);
      if (!order) return apiFail(res, 'Order not found', 1, 1);
      if (order.status === 0) {
        db.prepare('UPDATE recharge_orders SET status = 1, utr = ?, completed_at = ? WHERE id = ?')
          .run(String(body.utr || 'UTR-LOCAL'), now, order.id);
        adjustBalance(db, ctx.user.user_id, order.amount + order.bonus_amount, {
          typeId: 1,
          typeName: 'Deposit',
          orderNo: order.order_no,
          remark: `${order.pay_name} deposit confirmed`
        });
      }
      return apiOk(res, { orderNo, status: 1 });
    }

    case '/C2CRechargeCancel':
    case '/ArUpiCancelRechargeOrder':
    case '/ArUpiNoPayCancelOrder': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const orderNo = String(body.orderNo || '');
      db.prepare('UPDATE recharge_orders SET status = 2 WHERE order_no = ? AND user_id = ? AND status = 0')
        .run(orderNo, ctx.user.user_id);
      return apiOk(res, { cancelled: true });
    }

    case '/GetLocalRechargeOrderV3':
    case '/GetLocalRechargeOrderInfoV3':
    case '/C2CRechargeGetOrderDetail':
    case '/GetArUpiOnGoingOrder': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const order = db.prepare('SELECT * FROM recharge_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 1')
        .get(ctx.user.user_id);
      return apiOk(res, order || null);
    }

    case '/GetRechargeRecord': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const pageNo = Math.max(1, Number(body.pageNo || 1));
      const pageSize = Math.max(1, Number(body.pageSize || 20));
      const totalCount = db.prepare('SELECT COUNT(*) AS c FROM recharge_orders WHERE user_id = ?').get(ctx.user.user_id).c;
      const rows = db
        .prepare('SELECT * FROM recharge_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?')
        .all(ctx.user.user_id, pageSize, (pageNo - 1) * pageSize);
      return apiOk(res, {
        list: rows.map((r) => ({
          orderNumber: r.order_no,
          rechargeAmount: r.amount,
          bonusAmount: r.bonus_amount,
          payName: r.pay_name,
          state: r.status,
          addTime: new Date(r.created_at * 1000).toISOString().replace('T', ' ').slice(0, 19)
        })),
        pageNo,
        totalPage: Math.max(1, Math.ceil(totalCount / pageSize)),
        totalCount
      });
    }

    case '/GetWithdrawalTypes': {
      return apiOk(res, WITHDRAW_TYPES);
    }

    case '/GetBankList': {
      return apiOk(res, BANKS);
    }

    case '/getWithdrawals': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const withdrawType = body.withdrawid || body.type;
      const rows = withdrawType
        ? db.prepare('SELECT * FROM user_withdraw_accounts WHERE user_id = ? AND withdraw_type = ? ORDER BY id DESC').all(ctx.user.user_id, Number(withdrawType))
        : db.prepare('SELECT * FROM user_withdraw_accounts WHERE user_id = ? ORDER BY id DESC').all(ctx.user.user_id);

      return apiOk(res, {
        withdrawalslist: rows.map((a) => ({
          bid: a.id,
          type: a.withdraw_type,
          bankName: a.bank_name,
          beneficiaryName: a.account_name,
          accountNo: a.account_no,
          ifscCode: a.ifsc_or_network,
          upiId: a.upi_id,
          mobileNo: a.mobile_no,
          isDefault: a.is_default === 1
        })),
        lastTimeWithdrawName: ctx.user.real_name || ctx.user.nickname
      });
    }

    case '/SetWithdrawalBankCard': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const bankName = String(body.bankName || 'HDFC Bank').trim();
      const accountName = String(body.beneficiaryName || body.accountName || ctx.user.nickname).trim();
      const accountNo = String(body.accountNo || body.bankCard || '').trim();
      const ifsc = String(body.ifscCode || body.ifsc || '').trim();
      if (!accountNo) return apiFail(res, 'Bank account number required', 1, 1);
      const info = db.prepare(`
        INSERT INTO user_withdraw_accounts (user_id, withdraw_type, bank_name, account_name, account_no, ifsc_or_network, mobile_no, is_default, created_at)
        VALUES (?, 1, ?, ?, ?, ?, ?, 1, ?)
      `).run(ctx.user.user_id, bankName, accountName, accountNo, ifsc, String(body.mobileNo || ctx.user.phone || ''), now);
      return apiOk(res, { bid: info.lastInsertRowid }, 'Bank card bound');
    }

    case '/SetWithdrawalUPI':
    case '/SetWithdrawalFastUPI': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const upiId = String(body.upiId || body.upi || '').trim();
      if (!upiId || !upiId.includes('@')) return apiFail(res, 'Valid UPI ID required', 1, 1);
      const info = db.prepare(`
        INSERT INTO user_withdraw_accounts (user_id, withdraw_type, bank_name, account_name, upi_id, mobile_no, is_default, created_at)
        VALUES (?, 2, 'UPI', ?, ?, ?, 1, ?)
      `).run(ctx.user.user_id, String(body.beneficiaryName || ctx.user.nickname), upiId, String(body.mobileNo || ctx.user.phone || ''), now);
      return apiOk(res, { bid: info.lastInsertRowid, upiId }, 'UPI bound');
    }

    case '/SetWithdrawalUsdt': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const addr = String(body.usdtAddress || body.accountNo || '').trim();
      if (!addr) return apiFail(res, 'USDT address required', 1, 1);
      const info = db.prepare(`
        INSERT INTO user_withdraw_accounts (user_id, withdraw_type, bank_name, account_name, account_no, ifsc_or_network, is_default, created_at)
        VALUES (?, 3, 'USDT', ?, ?, ?, 1, ?)
      `).run(ctx.user.user_id, ctx.user.nickname, addr, String(body.network || 'TRC20'), now);
      return apiOk(res, { bid: info.lastInsertRowid }, 'USDT wallet bound');
    }

    case '/SetWithdrawalWallet':
    case '/SetWithdrawalCpf': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const accountNo = String(body.accountNo || body.cpf || '').trim();
      if (!accountNo) return apiFail(res, 'Account info required', 1, 1);
      const info = db.prepare(`
        INSERT INTO user_withdraw_accounts (user_id, withdraw_type, bank_name, account_name, account_no, is_default, created_at)
        VALUES (?, 4, ?, ?, ?, 1, ?)
      `).run(ctx.user.user_id, String(body.walletName || 'E-Wallet'), ctx.user.nickname, accountNo, now);
      return apiOk(res, { bid: info.lastInsertRowid }, 'Wallet bound');
    }

    case '/DeleteBankCard': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const bid = Number(body.bid || body.id || 0);
      db.prepare('DELETE FROM user_withdraw_accounts WHERE id = ? AND user_id = ?').run(bid, ctx.user.user_id);
      return apiOk(res, { deleted: true });
    }

    case '/NewSetWithdrawal': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const amount = Number(body.amount || 0);
      if (!Number.isFinite(amount) || amount < 100) {
        return apiFail(res, 'Minimum withdrawal amount is ₹100', 1, 1);
      }
      if (Number(ctx.user.balance) < amount) {
        return apiFail(res, 'Insufficient balance', 1, 1);
      }
      const bid = Number(body.bid || 0);
      const acc = bid
        ? db.prepare('SELECT * FROM user_withdraw_accounts WHERE id = ? AND user_id = ?').get(bid, ctx.user.user_id)
        : db.prepare('SELECT * FROM user_withdraw_accounts WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(ctx.user.user_id);
      if (!acc) return apiFail(res, 'Please bind a withdrawal account first', 1, 1);

      const orderNo = `WD${Date.now()}${crypto.randomInt(100, 999)}`;
      const nextBalance = adjustBalance(db, ctx.user.user_id, -amount, {
        typeId: 2,
        typeName: 'Withdraw',
        orderNo,
        remark: `Withdrawal to ${acc.bank_name} ${acc.upi_id || acc.account_no}`
      });

      const summary = `${acc.bank_name}: ${acc.upi_id || acc.account_no}`;
      db.prepare(`
        INSERT INTO withdraw_orders (order_no, user_id, withdraw_type, account_id, account_summary, amount, fee, actual_amount, status, remark, created_at, processed_at)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?, 1, 'Completed', ?, ?)
      `).run(orderNo, ctx.user.user_id, acc.withdraw_type, acc.id, summary, amount, amount, now, now);

      return apiOk(res, { orderNo, amount, balance: nextBalance, status: 1 }, 'Withdrawal submitted');
    }

    case '/GetWithdrawLog': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const pageNo = Math.max(1, Number(body.pageNo || 1));
      const pageSize = Math.max(1, Number(body.pageSize || 20));
      const totalCount = db.prepare('SELECT COUNT(*) AS c FROM withdraw_orders WHERE user_id = ?').get(ctx.user.user_id).c;
      const rows = db
        .prepare('SELECT * FROM withdraw_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?')
        .all(ctx.user.user_id, pageSize, (pageNo - 1) * pageSize);
      return apiOk(res, {
        list: rows.map((r) => ({
          orderNumber: r.order_no,
          price: r.amount,
          actualAmount: r.actual_amount,
          accountSummary: r.account_summary,
          state: r.status,
          remark: r.remark,
          addTime: new Date(r.created_at * 1000).toISOString().replace('T', ' ').slice(0, 19)
        })),
        pageNo,
        totalPage: Math.max(1, Math.ceil(totalCount / pageSize)),
        totalCount
      });
    }

    case '/GetUserRealName': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      return apiOk(res, { realName: ctx.user.real_name || ctx.user.nickname });
    }

    case '/CheckUpiIdExists':
    case '/CheckFastUpiIdExists':
      return apiOk(res, { exists: false });

    case '/GetNewUPIBindMobileNo': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      return apiOk(res, { mobileNo: ctx.user.phone || '' });
    }

    case '/SetWithdrawalFastUPISendOtp':
    case '/SetWithdrawalFastUPISendOtpByBid':
    case '/SetWithdrawalFastUPISendOtpByWithdrawId':
    case '/SetWithdrawalFastUPIVerifyOtp':
    case '/SetWithdrawalFastUPIVerifyOtpByWithdrawId':
      return apiOk(res, { ok: true });

    case '/GetListFastUpiNeedKycConnectWithdrawOrder':
    case '/GetC2CWithdrawRecord':
      return apiOk(res, { list: [], totalCount: 0 });

    case '/GetTransactionsTypes': {
      return apiOk(res, [
        { typeID: 0, typeName: 'All' },
        { typeID: 1, typeName: 'Deposit' },
        { typeID: 2, typeName: 'Withdraw' },
        { typeID: 3, typeName: 'Lottery Bet' },
        { typeID: 4, typeName: 'Lottery Win' },
        { typeID: 5, typeName: 'Activity Bonus' },
        { typeID: 6, typeName: 'SafeBox Transfer' }
      ]);
    }

    case '/GetTransactions': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const pageNo = Math.max(1, Number(body.pageNo || 1));
      const pageSize = Math.max(1, Number(body.pageSize || 20));
      const typeId = Number(body.type || body.typeId || 0);
      const where = typeId > 0 ? 'WHERE user_id = ? AND type_id = ?' : 'WHERE user_id = ?';
      const params = typeId > 0 ? [ctx.user.user_id, typeId] : [ctx.user.user_id];
      const totalCount = db.prepare(`SELECT COUNT(*) AS c FROM transactions ${where}`).get(...params).c;
      const rows = db
        .prepare(`SELECT * FROM transactions ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
        .all(...params, pageSize, (pageNo - 1) * pageSize);
      return apiOk(res, {
        list: rows.map((r) => ({
          id: r.id,
          typeID: r.type_id,
          typeName: r.type_name,
          amount: r.amount,
          balanceAfter: r.balance_after,
          orderNo: r.order_no,
          remark: r.remark,
          addTime: new Date(r.created_at * 1000).toISOString().replace('T', ' ').slice(0, 19)
        })),
        pageNo,
        totalPage: Math.max(1, Math.ceil(totalCount / pageSize)),
        totalCount
      });
    }

    // --- SafeBox ---
    case '/GetSafeInfo':
    case '/GetWealthState':
    case '/GetSafeAmount':
    case '/GetSafeUserAmount': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      return apiOk(res, {
        safeAmount: Number(ctx.user.safe_balance || 0),
        userAmount: Number(ctx.user.balance || 0),
        dayRate: 0.001,
        rateText: '0.10% Daily Interest',
        yesterdayInterest: Math.round(Number(ctx.user.safe_balance || 0) * 0.001 * 100) / 100,
        totalInterest: Math.round(Number(ctx.user.safe_balance || 0) * 0.012 * 100) / 100
      });
    }

    case '/SetSafeInto': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const amount = Number(body.amount || 0);
      if (!Number.isFinite(amount) || amount <= 0) return apiFail(res, 'Invalid amount', 1, 1);
      if (Number(ctx.user.balance) < amount) return apiFail(res, 'Insufficient wallet balance', 1, 1);

      const nextBal = adjustBalance(db, ctx.user.user_id, -amount, {
        typeId: 6,
        typeName: 'SafeBox Deposit',
        orderNo: `SF-IN-${Date.now()}`,
        remark: 'Transfer to SafeBox'
      });
      const nextSafe = Math.round((Number(ctx.user.safe_balance) + amount) * 100) / 100;
      db.prepare('UPDATE users SET safe_balance = ?, updated_at = ? WHERE user_id = ?').run(nextSafe, now, ctx.user.user_id);
      db.prepare('INSERT INTO safe_logs (user_id, direction, amount, balance_after, safe_after, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(ctx.user.user_id, 'in', amount, nextBal, nextSafe, now);
      return apiOk(res, { balance: nextBal, safeAmount: nextSafe }, 'Transferred to SafeBox');
    }

    case '/SetSafeBack': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const amount = Number(body.amount || 0);
      if (!Number.isFinite(amount) || amount <= 0) return apiFail(res, 'Invalid amount', 1, 1);
      if (Number(ctx.user.safe_balance) < amount) return apiFail(res, 'Insufficient SafeBox balance', 1, 1);

      const nextSafe = Math.round((Number(ctx.user.safe_balance) - amount) * 100) / 100;
      db.prepare('UPDATE users SET safe_balance = ?, updated_at = ? WHERE user_id = ?').run(nextSafe, now, ctx.user.user_id);
      const nextBal = adjustBalance(db, ctx.user.user_id, amount, {
        typeId: 6,
        typeName: 'SafeBox Withdraw',
        orderNo: `SF-OUT-${Date.now()}`,
        remark: 'Transfer from SafeBox'
      });
      db.prepare('INSERT INTO safe_logs (user_id, direction, amount, balance_after, safe_after, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(ctx.user.user_id, 'out', amount, nextBal, nextSafe, now);
      return apiOk(res, { balance: nextBal, safeAmount: nextSafe }, 'Transferred out of SafeBox');
    }

    case '/GetSafeList':
    case '/GetSafeLogList': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const rows = db.prepare('SELECT * FROM safe_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').all(ctx.user.user_id);
      return apiOk(res, {
        list: rows.map((r) => ({
          id: r.id,
          typeName: r.direction === 'in' ? 'Transfer In' : 'Transfer Out',
          amount: r.amount,
          balanceAfter: r.balance_after,
          safeAfter: r.safe_after,
          addTime: new Date(r.created_at * 1000).toISOString().replace('T', ' ').slice(0, 19)
        }))
      });
    }

    case '/CheckFirstPixRecharge':
    case '/GetC2CCancelReason':
      return apiOk(res, []);

    default:
      return undefined;
  }
}

function handleArWalletRoutes(pathname, req, res, body) {
  if (pathname === '/ar-wallet/health') {
    return sendJson(res, { status: 'ok', service: 'cashier' });
  }
  if (pathname.startsWith('/ar-wallet/')) {
    return sendJson(res, { code: 0, msg: 'ok', data: {} });
  }
  return undefined;
}

module.exports = {
  handleWalletRoutes,
  handleArWalletRoutes
};
