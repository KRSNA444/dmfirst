'use strict';

const { apiOk, apiFail } = require('../utils/response');
const { requireAuth } = require('./auth');
const {
  LOTTERY_TYPES,
  getCurrentIssue,
  getIssueHistory,
  placeLotteryBet,
  getMyLotteryBets
} = require('../services/lottery');

const RULES_TEXT = {
  wingo: 'WinGo Rules: Pick Green (2x / 1.5x on 5), Red (2x / 1.5x on 0), Violet (4.5x), Big (5-9, 2x), Small (0-4, 2x), or exact Number 0-9 (9x). 2% service fee applies.',
  trx: 'Trx WinGo Rules: Results are drawn each period with simulated TRON block height & hash verification.',
  k3: 'K3 Rules: 3 dice are rolled each round. Bet on Sum Big (11-18), Small (3-10), Odd, Even, or exact sum.',
  '5d': '5D Rules: 5 digits (A-E) are drawn each round. Bet on Big (>=23), Small (<23), Odd, Even, or Digit A.'
};

function handleLotteryRoutes(endpoint, req, res, db, body) {
  switch (endpoint) {
    // --- WinGo ---
    case '/GetTypeList':
      return apiOk(res, LOTTERY_TYPES.wingo);
    case '/GetGameIssue':
      return apiOk(res, getCurrentIssue(db, 'wingo', body.typeId || 1));
    case '/GetNoaverageEmerdList':
    case '/GetEmerdList':
      return apiOk(res, getIssueHistory(db, 'wingo', body.typeId || 1, Number(body.pageNo || 1), Number(body.pageSize || 10)));
    case '/GetMyEmerdList': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      return apiOk(res, getMyLotteryBets(db, ctx.user.user_id, 'wingo', body.typeId || null, Number(body.pageNo || 1), Number(body.pageSize || 10)));
    }
    case '/GameBetting': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      try {
        return apiOk(res, placeLotteryBet(db, ctx.user, 'wingo', body), 'Bet placed successfully');
      } catch (e) {
        return apiFail(res, e.message, 1, 1);
      }
    }
    case '/GetWinTheLotteryResult':
    case '/GetLastFiveIssueNumberResult': {
      const hist = getIssueHistory(db, 'wingo', body.typeId || 1, 1, 5);
      return apiOk(res, hist.list);
    }
    case '/GetRuleByTypeId':
      return apiOk(res, { gamePresentation: RULES_TEXT.wingo });

    // --- TrxWinGo ---
    case '/GetTRXtypeList':
      return apiOk(res, LOTTERY_TYPES.trx);
    case '/GetTRXGameIssue':
      return apiOk(res, getCurrentIssue(db, 'trx', body.typeId || 13));
    case '/GetTRXNoaverageEmerdList':
    case '/GetTRXEmerdList':
      return apiOk(res, getIssueHistory(db, 'trx', body.typeId || 13, Number(body.pageNo || 1), Number(body.pageSize || 10)));
    case '/GetTRXMyEmerdList': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      return apiOk(res, getMyLotteryBets(db, ctx.user.user_id, 'trx', body.typeId || null, Number(body.pageNo || 1), Number(body.pageSize || 10)));
    }
    case '/GameTRXBetting': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      try {
        return apiOk(res, placeLotteryBet(db, ctx.user, 'trx', body), 'Bet placed successfully');
      } catch (e) {
        return apiFail(res, e.message, 1, 1);
      }
    }
    case '/GetTrxWinTheLotteryResult': {
      const hist = getIssueHistory(db, 'trx', body.typeId || 13, 1, 5);
      return apiOk(res, hist.list);
    }
    case '/GetTRXRuleByTypeId':
      return apiOk(res, { gamePresentation: RULES_TEXT.trx });

    // --- K3 ---
    case '/GetK3TypeList':
      return apiOk(res, LOTTERY_TYPES.k3);
    case '/GetGameK3Issue':
      return apiOk(res, getCurrentIssue(db, 'k3', body.typeId || 9));
    case '/GetK3NoaverageEmerdList':
    case '/GetK3OneEmerd':
      return apiOk(res, getIssueHistory(db, 'k3', body.typeId || 9, Number(body.pageNo || 1), Number(body.pageSize || 10)));
    case '/GetMyK3EmerdList': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      return apiOk(res, getMyLotteryBets(db, ctx.user.user_id, 'k3', body.typeId || null, Number(body.pageNo || 1), Number(body.pageSize || 10)));
    }
    case '/GetK3OddsList':
      return apiOk(res, [
        { playType: 'Big', odds: 2.0 },
        { playType: 'Small', odds: 2.0 },
        { playType: 'Odd', odds: 2.0 },
        { playType: 'Even', odds: 2.0 },
        { playType: 'Sum', odds: 9.0 }
      ]);
    case '/K3GameBetting': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      try {
        return apiOk(res, placeLotteryBet(db, ctx.user, 'k3', body), 'Bet placed successfully');
      } catch (e) {
        return apiFail(res, e.message, 1, 1);
      }
    }
    case '/GetK3TheLotteryResult':
      return apiOk(res, getIssueHistory(db, 'k3', body.typeId || 9, 1, 5).list);
    case '/GetK3RuleByTypeId':
      return apiOk(res, { gamePresentation: RULES_TEXT.k3 });

    // --- 5D ---
    case '/Get5DtypeList':
      return apiOk(res, LOTTERY_TYPES['5d']);
    case '/GetGame5DIssue':
      return apiOk(res, getCurrentIssue(db, '5d', body.typeId || 5));
    case '/GetNoaverage5DEmerdList':
    case '/Get5DEmerdList':
    case '/Get5DOneEmerd':
      return apiOk(res, getIssueHistory(db, '5d', body.typeId || 5, Number(body.pageNo || 1), Number(body.pageSize || 10)));
    case '/GetMy5DEmerdList': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      return apiOk(res, getMyLotteryBets(db, ctx.user.user_id, '5d', body.typeId || null, Number(body.pageNo || 1), Number(body.pageSize || 10)));
    }
    case '/Get5DOddsList':
      return apiOk(res, [
        { playType: 'Big', odds: 2.0 },
        { playType: 'Small', odds: 2.0 },
        { playType: 'Odd', odds: 2.0 },
        { playType: 'Even', odds: 2.0 },
        { playType: 'Digit', odds: 9.0 }
      ]);
    case '/Game5DBetting': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      try {
        return apiOk(res, placeLotteryBet(db, ctx.user, '5d', body), 'Bet placed successfully');
      } catch (e) {
        return apiFail(res, e.message, 1, 1);
      }
    }
    case '/GetD5TheLotteryResult':
      return apiOk(res, getIssueHistory(db, '5d', body.typeId || 5, 1, 5).list);
    case '/Get5DRuleByTypeId':
      return apiOk(res, { gamePresentation: RULES_TEXT['5d'] });

    // --- Bingo18 / 4D / XoSo basics ---
    case '/GetBingo18GameConfig':
    case '/Get4DGameConfig':
    case '/GetXosoGameBaseData':
      return apiOk(res, { state: 1, minBet: 1, maxBet: 50000 });
    case '/GetGameBingo18Issue':
      return apiOk(res, getCurrentIssue(db, 'binguo', 7));
    case '/GetGame4DIssue':
      return apiOk(res, getCurrentIssue(db, '4d', 8));
    case '/GetBingo18LastGameResult':
    case '/GetBingo18Last50Result':
      return apiOk(res, getIssueHistory(db, 'binguo', 7, 1, 20).list);
    case '/Get4DGameResult':
    case '/Get4DGameResultByType':
      return apiOk(res, getIssueHistory(db, '4d', 8, 1, 10).list);
    case '/GetBingo18OddsList':
    case '/Get4DOddsList':
      return apiOk(res, []);
    case '/GetMyBingo18HistoryBetting':
    case '/GetMy4DHistoryBetting':
    case '/GetXosoRecordPageList':
    case '/GetFXosoRecordPageList': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      return apiOk(res, { list: [], totalCount: 0 });
    }

    default:
      return undefined;
  }
}

module.exports = {
  handleLotteryRoutes
};
