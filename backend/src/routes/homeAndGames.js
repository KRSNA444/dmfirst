'use strict';

const config = require('../config');
const { apiOk, apiFail, nowSeconds } = require('../utils/response');
const { getSessionUser, requireAuth } = require('./auth');
const { LOTTERY_TYPES, findTypeConfig } = require('../services/lottery');

const LOTTERY_CATEGORIES = [
  {
    id: 1,
    categoryCode: 'WinGo',
    name: 'Win Go',
    slotsName: 'Win Go',
    vendorName: 'DmFirst Lottery',
    categoryImg: '/ossimg/dmfirst/lotterycategory/lotterycategory_20260828124739i4t5.png',
    state: 1
  },
  {
    id: 2,
    categoryCode: 'K3',
    name: 'K3 Lotre',
    slotsName: 'K3 Lotre',
    vendorName: 'DmFirst Lottery',
    categoryImg: '/ossimg/dmfirst/lotterycategory/lotterycategory_20260828124618bdoa.png',
    state: 1
  },
  {
    id: 3,
    categoryCode: '5D',
    name: '5D Lotre',
    slotsName: '5D Lotre',
    vendorName: 'DmFirst Lottery',
    categoryImg: '/ossimg/dmfirst/lotterycategory/lotterycategory_2026082812462757nw.png',
    state: 1
  },
  {
    id: 4,
    categoryCode: 'WinTrx',
    name: 'Trx Win Go',
    slotsName: 'Trx Win Go',
    vendorName: 'TRON Hash',
    categoryImg: '/ossimg/dmfirst/lotterycategory/lotterycategory_20260828124639ur91.png',
    state: 1
  },
  {
    id: 5,
    categoryCode: 'XoSo',
    name: 'MotoRace',
    slotsName: 'MotoRace',
    vendorName: 'DmFirst Lottery',
    categoryImg: '/ossimg/dmfirst/lotterycategory/lotterycategory_20260828124653sgg9.png',
    state: 1
  }
];

function formatGameRow(g) {
  return {
    id: g.id,
    gameID: g.game_code,
    gameCode: g.game_code,
    gameName: g.game_name_en,
    gameNameEn: g.game_name_en,
    slotsName: g.game_name_en,
    name: g.game_name_en,
    vendorCode: g.vendor_code,
    vendorName: g.vendor_name || g.vendor_code,
    vendorId: g.id,
    slotsTypeID: g.id,
    categoryCode: g.category_code,
    img: g.img_url,
    imgUrl: g.img_url,
    vendorImg: g.img_url,
    state: g.state,
    isMaintain: g.is_maintain,
    isGameSaasMaintain: 0,
    winRate: g.win_rate
  };
}

function handleHomeAndGameRoutes(endpoint, req, res, db, body, baseOrigin) {
  const now = nowSeconds();
  const getSetting = (key, fallback) => {
    const row = db.prepare('SELECT value_json FROM kv_settings WHERE key = ?').get(key);
    if (!row) return fallback;
    try { return JSON.parse(row.value_json); } catch { return fallback; }
  };

  switch (endpoint) {
    case '/GetHomeSettings': {
      return apiOk(res, {
        projectName: config.PROJECT_NAME,
        headLogo: `${baseOrigin}/ossimg/dmfirst/other/h5setting_20260831205223148v.png`,
        projectLogo: `${baseOrigin}/ossimg/dmfirst/other/h5setting_20260831205223148v.png`,
        webIco: `${baseOrigin}/ossimg/dmfirst/other/h5setting_20260831205232ljah.png`,
        dollarSign: config.DEFAULT_CURRENCY,
        upperOrLower: '1',
        languages: 'en|hd|zh|vi|th|id|my|bra|rus|ph|bd|pk|ar|sw|md|ta|te',
        defaultCurrentLanguage: 'en',
        isOpenLoginChangeLanguage: '1',
        areaPhoneLenList: [
          { area: '+91', len: '10' },
          { area: '+1', len: '10' },
          { area: '+86', len: '11' },
          { area: '+84', len: '9-10' },
          { area: '+66', len: '9' },
          { area: '+62', len: '9-12' },
          { area: '+60', len: '9-10' },
          { area: '+63', len: '10' },
          { area: '+92', len: '10' },
          { area: '+880', len: '10' }
        ],
        isShowAppDownloadUp: true,
        isShowAppDownloadDown: true,
        isShowLotteryDragon: true,
        isShowDownAppBonusAmountSwitch: true,
        isOpenDownAppRewardSwitch: true,
        downAppBonusAmount: 100,
        downAppRechargeAmount: 200,
        jackportMaxReswadAmount: 100000,
        isSplitLocalEWallet: false,
        ossUrl: `${baseOrigin}/ossimg`,
        rewardValidityTime: 7,
        isShowHotGameWinOdds: true,
        isShowAppHandCodeWashingSwitch: true,
        bigTurntableLink: '/turntable',
        bigTurntableImgUrl: `${baseOrigin}/assets/png/turntable_icon-BEB6XBBJ.png`,
        homeBigTurntableLink: '/activity/Turntable',
        homeBigTurntableImgUrl: `${baseOrigin}/assets/png/turntable_icon-BEB6XBBJ.png`,
        homeBigTurntableSwitch: true,
        isOpenTurntable: true,
        isOpenInvitedWheel: true,
        invitedWheelImgUrl: `${baseOrigin}/ossimg/dmfirst/tab/wheel.png`,
        invitedWheelTotalPrizeAmount: 500,
        isShowRewardCenter: true,
        bonusCenterImgUrl: `${baseOrigin}/ossimg/dmfirst/tab/wheel.png`,
        lotteryDragonIcon: '',
        telegramExternalLink: '',
        telegramImgUrl: '',
        isPartnerReward: true,
        isSelfCustomerService: true,
        webSiteUrl: baseOrigin,
        firstDepositRewardCodeAmount: '1',
        isOpenRegisterPhoneFirstZeroSwitch: false,
        isOpenAdjustEvent: false,
        firebaseConfig: {},
        jgConfig: null,
        isOpenArLottery: false,
        isSwitchSaasBalance: false,
        arUpiInputUtrSwitch: true,
        arUpiChannelIds: [26000, 26001, 26010, 26011],
        arbApiDomains: [{ domainType: 3, domain: baseOrigin }],
        arbApiUrl: [baseOrigin],
        isOpenBrowserConsoleDebug: true,
        needKycValidIsOpen: false,
        needFastKycValidIsOpen: false,
        isOpenRechargeAutoWeight: true,
        eventRegionConfigList: [],
        lastestAppVersionInfo: null
      });
    }

    case '/GetPwaDomainList': {
      return apiOk(res, [baseOrigin]);
    }

    case '/HomePwaSettingPageInfo':
    case '/GetAppDownloadUrl': {
      return apiOk(res, { url: baseOrigin, apkUrl: baseOrigin + '/downloadCenter', iosUrl: baseOrigin + '/downloadCenter/ios' });
    }

    case '/GetAppDownloadConfigList': {
      return apiOk(res, [
        { platform: 'android', version: '1.0.3', downloadUrl: baseOrigin + '/downloadCenter', bonusAmount: 100 },
        { platform: 'ios', version: '1.0.3', downloadUrl: baseOrigin + '/downloadCenter/ios', bonusAmount: 100 }
      ]);
    }

    case '/GetBannerList': {
      const rows = db.prepare('SELECT * FROM banners WHERE state = 1 ORDER BY sort ASC').all();
      return apiOk(
        res,
        rows.map((b) => ({
          id: b.id,
          title: b.title,
          bannerUrl: `${baseOrigin}${b.banner_url}`,
          jumpLinkType: b.jump_link_type,
          categoryType: b.category_type,
          vendorCode: b.vendor_code,
          gameCode: b.game_code,
          url: b.url
        }))
      );
    }

    case '/GetBannerTypeList': {
      const rows = db.prepare('SELECT * FROM banners WHERE state = 1 ORDER BY sort ASC').all();
      return apiOk(res, rows.map((b) => ({ id: b.id, bannerUrl: `${baseOrigin}${b.banner_url}`, title: b.title })));
    }

    case '/GetGameCategoryList': {
      const rows = db.prepare('SELECT * FROM game_categories WHERE state = 1 ORDER BY sort ASC').all();
      return apiOk(
        res,
        rows.map((c) => ({
          id: c.id,
          categoryCode: c.category_code,
          categoryName: c.category_name,
          categoryImg: `${baseOrigin}${c.category_img}`,
          state: c.state,
          sort: c.sort
        }))
      );
    }

    case '/GetLotteryCategoryList': {
      return apiOk(
        res,
        LOTTERY_CATEGORIES.map((c) => ({
          ...c,
          categoryImg: `${baseOrigin}${c.categoryImg}`
        }))
      );
    }

    case '/GetAllGameList': {
      const all = db.prepare('SELECT * FROM games WHERE state = 1 ORDER BY sort ASC').all();
      const byCat = { slot: [], flash: [], fish: [], casino: [], sport: [], pvc: [], chess: [], video: [] };
      const platformList = [];
      const clicksTopList = [];

      for (const raw of all) {
        const g = formatGameRow({ ...raw, img_url: `${baseOrigin}${raw.img_url}` });
        if (byCat[raw.category_code]) byCat[raw.category_code].push(g);
        if (raw.category_code === 'pvc') byCat.chess.push(g);
        if (raw.category_code === 'casino') byCat.video.push(g);
        if (raw.is_platform) platformList.push(g);
        if (raw.is_hot) clicksTopList.push(g);
      }

      const lottery = LOTTERY_CATEGORIES.map((c) => ({
        ...c,
        categoryImg: `${baseOrigin}${c.categoryImg}`
      }));

      return apiOk(res, {
        popular: {
          platformList,
          clicksTopList,
          clicksVideoTopList: byCat.casino
        },
        lottery,
        slot: byCat.slot,
        flash: byCat.flash,
        fish: byCat.fish,
        casino: byCat.casino,
        video: byCat.video,
        sport: byCat.sport,
        pvc: byCat.pvc,
        chess: byCat.chess
      });
    }

    case '/GetElectronWithChildGame': {
      const rows = db
        .prepare(`SELECT * FROM games WHERE state = 1 AND category_code IN ('slot', 'flash', 'fish') ORDER BY sort ASC`)
        .all();
      const map = new Map();
      for (const raw of rows) {
        if (!map.has(raw.vendor_code)) {
          map.set(raw.vendor_code, {
            vendorCode: raw.vendor_code,
            vendorName: raw.vendor_name || raw.vendor_code,
            childList: []
          });
        }
        map.get(raw.vendor_code).childList.push(formatGameRow({ ...raw, img_url: `${baseOrigin}${raw.img_url}` }));
      }
      return apiOk(res, Array.from(map.values()));
    }

    case '/GetVideWithChildGame': {
      const rows = db.prepare(`SELECT * FROM games WHERE state = 1 AND category_code = 'casino' ORDER BY sort ASC`).all();
      return apiOk(res, rows.map((r) => formatGameRow({ ...r, img_url: `${baseOrigin}${r.img_url}` })));
    }

    case '/GetThirdGameCategory':
    case '/GetThirdGameList':
    case '/GetSmallGameOrFishList': {
      const gameType = Number(body.gameType || body.categoryType || 0);
      let cat = 'slot';
      if (gameType === 3) cat = 'fish';
      if (gameType === 6) cat = 'flash';
      if (gameType === 1) cat = 'casino';
      if (gameType === 2) cat = 'sport';
      if (gameType === 4) cat = 'pvc';
      const rows = db.prepare('SELECT * FROM games WHERE state = 1 AND category_code = ? ORDER BY sort ASC').all(cat);
      return apiOk(res, rows.map((r) => formatGameRow({ ...r, img_url: `${baseOrigin}${r.img_url}` })));
    }

    case '/GetAllowBetSetting': {
      const ctx = getSessionUser(req, db, body);
      const user = ctx?.user;
      return apiOk(res, {
        allowNoRechargeGame: '1',
        canDirectToGame: true,
        userRechargeTimes: user ? user.recharge_times : 1,
        lowestRechargeAmountToGame: 0,
        userRechargeAmount: user ? user.total_recharge : 0
      });
    }

    case '/GetGameUrl': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const vendorCode = encodeURIComponent(String(body.vendorCode || 'JILI'));
      const gameCode = encodeURIComponent(String(body.gameCode || '224'));
      return apiOk(res, {
        url: `${baseOrigin}/play/${vendorCode}/${gameCode}`,
        returnType: 1
      });
    }

    case '/GameStatis': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const row = db
        .prepare('SELECT COUNT(*) AS betCount, COALESCE(SUM(amount), 0) AS betAmount, COALESCE(SUM(win_amount), 0) AS winAmount FROM lottery_bets WHERE user_id = ?')
        .get(ctx.user.user_id);
      return apiOk(res, {
        totalBetAmount: row.betAmount,
        totalWinAmount: row.winAmount,
        totalBetCount: row.betCount,
        list: [
          { name: 'Lottery', betCount: row.betCount, betAmount: row.betAmount, winAmount: row.winAmount }
        ]
      });
    }

    case '/GetNewMyEmerdList': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const pageNo = Math.max(1, Number(body.pageNo || 1));
      const pageSize = Math.max(1, Number(body.pageSize || 20));
      const total = db.prepare('SELECT COUNT(*) AS c FROM lottery_bets WHERE user_id = ?').get(ctx.user.user_id).c;
      const rows = db
        .prepare('SELECT * FROM lottery_bets WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?')
        .all(ctx.user.user_id, pageSize, (pageNo - 1) * pageSize);
      return apiOk(res, {
        list: rows.map((r) => ({
          orderNumber: r.order_no,
          gameType: r.game_group.toUpperCase(),
          issueNumber: r.issue_number,
          selectValue: r.select_value,
          amount: r.amount,
          winAmount: r.win_amount,
          status: r.status,
          addTime: new Date(r.created_at * 1000).toISOString().replace('T', ' ').slice(0, 19)
        })),
        pageNo,
        totalPage: Math.max(1, Math.ceil(total / pageSize)),
        totalCount: total
      });
    }

    case '/GetDailyProfitRank': {
      const topGames = db.prepare('SELECT * FROM games WHERE state = 1 ORDER BY is_hot DESC, sort ASC LIMIT 8').all();
      const names = ['Mem***481', 'Mem***902', 'Raj***117', 'Avi***530', 'Kri***844', 'Dev***209', 'Vik***665', 'Aar***318'];
      const amounts = [28450, 19320, 15600, 12480, 9870, 7640, 6250, 4910];
      const dataList = topGames.map((g, idx) => ({
        imgUrl: `${baseOrigin}${g.img_url}`,
        gameNameEn: g.game_name_en,
        slotsName: g.game_name_en,
        amount: amounts[idx] || 3500,
        nickName: names[idx] || `Mem***${100 + idx}`,
        entryType: 'gameItem',
        typeName: g.category_code,
        vendorCode: g.vendor_code,
        gameCode: g.game_code
      }));
      const penarikanList = [
        { nickName: 'King***777', price: 185400 },
        { nickName: 'Ace***909', price: 142800 },
        { nickName: 'Lucky***18', price: 119650 },
        { nickName: 'Raj***512', price: 89400 },
        { nickName: 'Dev***301', price: 74200 },
        { nickName: 'Vip***888', price: 61900 },
        { nickName: 'Win***245', price: 54300 },
        { nickName: 'Star***670', price: 48150 },
        { nickName: 'Pro***432', price: 39800 },
        { nickName: 'Max***104', price: 32600 }
      ];
      return apiOk(res, { dataList, penarikanList });
    }

    case '/GetSiteMessageList': {
      const pageNo = Math.max(1, Number(body.pageNo || 1));
      const pageSize = Math.max(1, Number(body.pageSize || 10));
      const rows = db
        .prepare('SELECT * FROM site_messages ORDER BY sort ASC, created_at DESC LIMIT ? OFFSET ?')
        .all(pageSize, (pageNo - 1) * pageSize);
      return apiOk(res, {
        list: rows.map((m) => ({
          id: m.id,
          title: m.title,
          siteMessage: m.site_message,
          addTime: new Date(m.created_at * 1000).toISOString().replace('T', ' ').slice(0, 19)
        }))
      });
    }

    case '/GetSitePopMsgList': {
      // Return empty array by default so homepage opens cleanly without blocking popups; announcements remain in NoticeBar/Messages
      return apiOk(res, []);
    }

    case '/GetMessageList': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const rows = db
        .prepare('SELECT * FROM user_messages WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
        .all(ctx.user.user_id);
      return apiOk(res, {
        list: rows.map((m) => ({
          messageID: m.id,
          title: m.title,
          content: m.content,
          state: m.is_read,
          addTime: new Date(m.created_at * 1000).toISOString().replace('T', ' ').slice(0, 19)
        })),
        totalCount: rows.length
      });
    }

    case '/SetOneMessageState': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      const id = Number(body.messageID || body.id || 0);
      db.prepare('UPDATE user_messages SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, ctx.user.user_id);
      return apiOk(res, { updated: true });
    }

    case '/SetAllMessageState':
    case '/OneKeyMarkAllData': {
      const ctx = requireAuth(req, res, db, body);
      if (!ctx) return;
      db.prepare('UPDATE user_messages SET is_read = 1 WHERE user_id = ?').run(ctx.user.user_id);
      return apiOk(res, { updated: true });
    }

    case '/GetHomeGrandAwardPageList':
    case '/GetGrandAwardPageList': {
      return apiOk(res, {
        list: [
          { id: 1, gameName: 'Super Ace', multiple: 120, winAmount: 12000, bonusAmount: 500, nickName: 'Ace***90', state: 0 },
          { id: 2, gameName: 'Aviator', multiple: 85, winAmount: 8500, bonusAmount: 300, nickName: 'Sky***21', state: 0 }
        ],
        totalCount: 2
      });
    }

    case '/GetGrandAwardConfigList': {
      return apiOk(res, [
        { minMultiple: 10, maxMultiple: 49, rewardAmount: 50 },
        { minMultiple: 50, maxMultiple: 99, rewardAmount: 200 },
        { minMultiple: 100, maxMultiple: 9999, rewardAmount: 500 }
      ]);
    }

    case '/ReceiveGrandAward':
    case '/ReceiveAllGrandAward': {
      return apiOk(res, { orderCount: 0, totalReceiveAmount: 0 });
    }

    case '/GetSelfCustomerServiceLink': {
      return apiOk(res, `${baseOrigin}/main/CustomerService`);
    }

    case '/GetCustomerServiceTypelist':
    case '/GetAgentServiceTypeList': {
      return apiOk(res, [
        { typeID: 1, name: '24/7 Live Support', description: 'Deposit, withdrawal & account help' },
        { typeID: 2, name: 'VIP & Rebate Desk', description: 'VIP level, cashback & gift support' }
      ]);
    }

    case '/GetCustomerServiceList':
    case '/GetAgentServiceList': {
      return apiOk(res, [
        { id: 1, name: 'Online Support Desk', url: `${baseOrigin}/main/CustomerService` }
      ]);
    }

    case '/GetCustomerServiceGroup': {
      return apiOk(res, []);
    }

    case '/GetProtocols':
    case '/GetAgreement': {
      return apiOk(res, {
        title: 'DmFirst User Agreement & Privacy Policy',
        content: 'Welcome to DmFirst. Please play responsibly. All transactions, game rounds, and rewards are recorded in your account ledger.'
      });
    }

    case '/GetPlayingGuide': {
      return apiOk(res, {
        title: 'Beginner Playing Guide',
        content: '1. Deposit or use your starter wallet balance.\n2. Choose WinGo, K3, 5D, or Slots/Crash games.\n3. Place bets before the round countdown ends.\n4. Winnings are settled automatically to your main wallet.'
      });
    }

    case '/SubmitSuggest': {
      const ctx = getSessionUser(req, db, body);
      const content = String(body.content || body.suggest || body.remark || '').trim();
      if (!content) return apiFail(res, 'Feedback content is required', 1, 1);
      db.prepare('INSERT INTO feedbacks (user_id, content, contact, created_at) VALUES (?, ?, ?, ?)')
        .run(ctx?.user?.user_id || 0, content, String(body.contact || ''), now);
      return apiOk(res, { submitted: true }, 'Feedback submitted');
    }

    case '/GetDateTimeScopeTypes': {
      return apiOk(res, [
        { key: 1, name: 'Today' },
        { key: 2, name: 'Yesterday' },
        { key: 3, name: 'This Week' },
        { key: 4, name: 'This Month' }
      ]);
    }

    case '/GetLongDragon': {
      return apiOk(res, [
        { gameName: 'WinGo 1Min', typeID: 1, playType: 'Big/Small', streak: 4, currentValue: 'Big' },
        { gameName: 'K3 1Min', typeID: 9, playType: 'Odd/Even', streak: 3, currentValue: 'Odd' }
      ]);
    }

    case '/GetLoadedSetting': {
      const ctx = getSessionUser(req, db, body);
      return apiOk(res, {
        needPopupFirstRecharge: false,
        isExistGrandAward: false,
        children_Lv_RebateAmount_Yesterday: 0,
        returnAwards: 0,
        registerGiftAmount: 0,
        downAppRewardBonusAmount: 0,
        isARPay: false,
        isLandingPageEnabled: false,
        landingPageUrl: '',
        financePromptText: '',
        isFinancePromptTextEnabled: false,
        returnNewRechargeAwards: null,
        activityRedDot: {
          activityAwardCount: 1,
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

    case '/GetSysConfig':
    case '/GetUserConfig': {
      return apiOk(res, {
        isOpenLoginChangeLanguage: '1',
        isOpenCaptcha: '0',
        isOpenRegisterCaptcha: '0',
        isOpenSmsLogin: '0',
        isOpenEmailLogin: '1',
        isOpenMobileLogin: '1',
        isOpenExternalAccount: '0',
        checkApiDomain: false,
        checkApk: false,
        isAllowBindPhone: '1',
        isAllowBindEmail: '1',
        isOpenGoogleVerify: '0',
        customerService: '',
        customerServiceUrl: '',
        downloadUrl: '',
        appDownloadUrl: '',
        isShowAppDownload: '0',
        isSplitLocalEWallet: false,
        saasBalance: false,
        tenant: 'ar103'
      });
    }

    case '/GetCustomerServiceLink': {
      const service = getSetting('agency_customer_service', { link: '', type: 0 });
      return apiOk(res, service && typeof service === 'object' ? service : { link: '', type: 0 });
    }

    case '/GetDownloadConfig': {
      return apiOk(res, { downloadUrl: '', appDownloadUrl: '', isShowAppDownload: '0' });
    }

    case '/GetMetaData':
    case '/GetPlatformConfig': {
      return apiOk(res, { data: {} });
    }

    case '/GetLangConfig': {
      return apiOk(res, { langList: ['en'], defaultLang: 'en' });
    }

    case '/GetNoticeList': {
      return apiOk(res, { list: [], total: 0 });
    }

    case '/GetSiteInfo': {
      return apiOk(res, {
        siteName: 'DmFirst',
        siteUrl: `http://127.0.0.1:${config.PORT}`,
        logo: `http://127.0.0.1:${config.PORT}/ossimg/dmfirst/other/h5setting_20260831205223148v.png`
      });
    }

    default:
      return undefined;
  }
}

module.exports = {
  LOTTERY_CATEGORIES,
  handleHomeAndGameRoutes
};
