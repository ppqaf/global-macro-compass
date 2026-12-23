/**
 * 全球宏观周期罗盘 · 核心定量与因果引擎
 * 包含：
 * 1. 双层解耦温度计引擎（全局 5 维度加权 + 四大资产独立温度分表）
 * 2. 6 大跨资产因果连锁反应实时监测与交互沙盘
 * 3. 全球财经政策新闻四级影响自动拆解引擎
 * 4. 30 天制度日历引擎 & 纯客观规则化稳健配置/风控红线引擎
 */
(function (global) {
  'use strict';

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function lerpScore(val, points) {
    if (val === null || val === undefined || Number.isNaN(val)) return 50;
    if (val <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      if (val <= x1) {
        const t = (val - x0) / (x1 - x0 || 1);
        return y0 + t * (y1 - y0);
      }
    }
    return points[points.length - 1][1];
  }

  function getZone(temp) {
    if (temp < 20) return { key: 'freeze', label: '极寒低估', short: '极寒', color: '#38BDF8', desc: '高安全边际区间，具备显著左侧赔率' };
    if (temp < 40) return { key: 'cool', label: '偏冷性价比', short: '偏冷', color: '#2DD4BF', desc: '估值或情绪偏低，适合分批定投配置' };
    if (temp < 60) return { key: 'neutral', label: '中性均衡', short: '中性', color: '#10B981', desc: '多空相对均衡，维持基准配置与纪律' };
    if (temp < 80) return { key: 'warm', label: '偏热警戒', short: '偏热', color: '#F59E0B', desc: '估值/利率压力抬升，放缓追高、强化风控' };
    return { key: 'hot', label: '过热高危', short: '过热', color: '#EF4444', desc: '风险收益比显著恶化，优先收缩敞口与防守' };
  }

  function getAssetActionTag(temp, isBond) {
    if (isBond) {
      if (temp < 35) return { label: '高配置价值', color: '#38BDF8' };
      if (temp < 55) return { label: '中性锁息', color: '#10B981' };
      if (temp < 75) return { label: '短久期防守', color: '#F59E0B' };
      return { label: '债券偏贵/仅留短债', color: '#EF4444' };
    }
    if (temp < 25) return { label: '左侧分批买点', color: '#38BDF8' };
    if (temp < 42) return { label: '偏冷可定投', color: '#2DD4BF' };
    if (temp < 60) return { label: '基准持有', color: '#10B981' };
    if (temp < 78) return { label: '谨慎勿追高', color: '#F59E0B' };
    return { label: '逢高分批降仓', color: '#EF4444' };
  }

  function num(obj, fallback) {
    if (obj && typeof obj.value === 'number' && !Number.isNaN(obj.value)) return obj.value;
    if (typeof obj === 'number' && !Number.isNaN(obj)) return obj;
    return fallback;
  }

  /**
   * 1. 制度日历检测引擎（覆盖未来 30 天 + 当前所处窗口）
   */
  function evaluateInstitutionalCalendar(refDate) {
    const now = refDate ? new Date(refDate) : new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const day = now.getDate();
    const mmdd = month * 100 + day;

    const events = [];
    let calendarStressAdj = 50; // 50 neutral; >50 riskier window, <50 favorable window

    // US Buyback blackout windows: ~Mar 15-Apr 15, Jun 15-Jul 15, Sep 15-Oct 15, Dec 15-Jan 15
    const inBuybackBlackout =
      (mmdd >= 315 && mmdd <= 415) ||
      (mmdd >= 615 && mmdd <= 715) ||
      (mmdd >= 915 && mmdd <= 1015) ||
      (mmdd >= 1215 || mmdd <= 115);

    if (inBuybackBlackout) {
      calendarStressAdj += 8;
      events.push({
        region: '美股',
        title: '财报季企业回购静默期（Buyback Blackout）',
        window: '季报前约 4 周至披露后 2 日',
        impact: '中性偏谨慎',
        severity: 'warn',
        detail: '标普 500 上市公司暂停二级市场主动回购，最大边际买盘暂时缺席，指数对利空消息的承接弹性下降（来源：文档05/06）。'
      });
    }

    // US September Curse & 9/15 Corporate Tax
    if (month === 9 || (month === 8 && day >= 20)) {
      calendarStressAdj += 14;
      events.push({
        region: '美股',
        title: '9 月魔咒与 9/15 企业季度缴税抽水窗',
        window: '8 月下旬 – 9 月底',
        impact: '流动性承压',
        severity: 'danger',
        detail: '1990–2024 年标普 9 月平均回报 -0.84%，叠加 9/15 全年最大企业税款缴入 TGA 账户与回购静默期，历史波动显著放大（来源：文档01/05/06）。'
      });
    }

    // US April 15 Personal Tax Day
    if (month === 4 || (month === 3 && day >= 20)) {
      calendarStressAdj += 6;
      events.push({
        region: '美股',
        title: '4/15 美国个人所得税截止日（先抑后扬）',
        window: '3 月下旬 – 4 月中旬',
        impact: '短期抛压',
        severity: 'warn',
        detail: '居民卖出金融资产缴税叠加财政部 TGA 回笼，常见“税前承压、4 月下旬资金回流修复”的节奏（来源：文档03/05）。'
      });
    }

    // US November Buyback Peak
    if (month === 11) {
      calendarStressAdj -= 10;
      events.push({
        region: '美股',
        title: '11 月美股企业回购活跃高峰月',
        window: '11 月全月',
        impact: '买盘支撑',
        severity: 'good',
        detail: '三季报披露完毕后企业回购解禁，11 月历史上为美股回购第二活跃月，但若 11 月中旬 VIX ≥ 18 需警惕年末回落（来源：文档06）。'
      });
    }

    // US Santa Rally (Dec 15 - Jan 5)
    if ((month === 12 && day >= 10) || (month === 1 && day <= 7)) {
      calendarStressAdj -= 6;
      events.push({
        region: '美股',
        title: '圣诞行情与年末税损抛售切换窗',
        window: '12 月 15 日 – 次年 1 月初 2 交易日',
        impact: '季节性偏暖（需VIX过滤）',
        severity: 'good',
        detail: '年末最后 5 个交易日 + 次年最初 2 个交易日胜率偏高，涨幅常集中于 12/15 之后；但若期间 VIX 持续 ≥ 18 则效应显著减弱（来源：文档01/06/08）。'
      });
    }

    // A-share Earnings Minefields (Dec 15 - Jan 31 & Mar 20 - Apr 30)
    if ((month === 12 && day >= 15) || month === 1) {
      calendarStressAdj += 10;
      events.push({
        region: 'A股',
        title: 'A 股年报业绩预告高危避雷窗（1/31 截止）',
        window: '12 月中下旬 – 1 月 31 日',
        impact: '小微盘业绩排雷',
        severity: 'danger',
        detail: '1/31 前强制披露业绩暴雷预告，无现金流支撑的题材股与微盘股面临集中证伪出清，严守基本面六要素（来源：文档02/06）。'
      });
    }
    if ((month === 3 && day >= 20) || month === 4) {
      calendarStressAdj += 12;
      events.push({
        region: 'A股',
        title: 'A 股年报与一季报叠加披露季（4/30 截止）',
        window: '3 月下旬 – 4 月 30 日',
        impact: '基本面大考',
        severity: 'danger',
        detail: '4 月为 A 股全年最严格的财务验证窗口，商誉减值、扣非亏损及 ST 退市风险集中释放，配置应向高股息与大盘宽基收敛（来源：文档02/06）。'
      });
    }

    // A-share June MPA + Semi-annual liquidity
    if (month === 6 || (month === 5 && day >= 25)) {
      calendarStressAdj += 7;
      events.push({
        region: 'A股',
        title: '6 月底银行 MPA 考核与年中流动性窗口',
        window: '6 月中下旬',
        impact: '资金面扰动',
        severity: 'warn',
        detail: '银行年中 MPA 考核与公募半年排名调仓叠加，需盯紧 DR007 与政府债净发行节奏（来源：文档03/04）。'
      });
    }

    // A-share July Politburo & August policy vacuum
    if (month === 7 || (month === 8 && day <= 20)) {
      events.push({
        region: 'A股',
        title: '7 月底政治局会议与 8 月中报/政策真空期',
        window: '7 月下旬 – 8 月 31 日',
        impact: '重磅定调+中报检验',
        severity: 'info',
        detail: '政治局会议为最高级别政策锚，8 月上中旬进入政策真空与中报兑现期，谨防高位题材筹码兑现（来源：文档04/06）。'
      });
    }

    // A-share Golden Week / Spring Festival T-2 to T+3
    if ((month === 9 && day >= 20) || (month === 10 && day <= 12)) {
      events.push({
        region: 'A股',
        title: '国庆长假避险回流日历效应（T-2 至 T+3）',
        window: '节前 2 日 – 节后 3 日',
        impact: '节后回流规律',
        severity: 'good',
        detail: '2015 年以来中证 1000 长假策略 9 胜 2 负、均收益 2.9%，本质源于杠杆资金节前避险撤离、节后回补（来源：文档06）。'
      });
    }

    if (events.length === 0) {
      events.push({
        region: '全球',
        title: '常规日历过渡期（无极端制度性抽水窗）',
        window: `${month} 月中旬`,
        impact: '中性',
        severity: 'info',
        detail: '当前未处于美股 9 月税期或 A 股 1/4 月财报暴雷高峰，市场主要受核心宏观数据与利率预期主导。'
      });
    }

    return {
      dateStr: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      score: clamp(Math.round(calendarStressAdj), 15, 85),
      inBuybackBlackout,
      events
    };
  }

  /**
   * 2. 双层解耦温度计引擎
   */
  function computeThermometers(data) {
    const m = data.indicators || {};
    const calendar = evaluateInstitutionalCalendar(data.updated_at);

    // Core raw readings
    const us10y = num(m.us10y, 4.35);
    const us30y = num(m.us30y, 4.60);
    const t10y2y = num(m.t10y2y, 0.25);
    const tips10y = num(m.tips10y, 2.05);
    const fedfunds = num(m.fedfunds, 4.50);
    const fedCycle = (m.fedfunds && m.fedfunds.cycle) || 'hold'; // 'hike' | 'hold' | 'cut'
    const debtToGdp = num(m.debt_to_gdp, 122.0);
    const netIntToGdp = num(m.net_interest_to_gdp, 3.2);

    const spx = num(m.spx, 5900);
    const spxPe = num(m.spx_pe, 24.5);
    const spxDrawdown = num(m.spx_drawdown_52w, -2.5); // negative %
    const ndxDrawdown = num(m.ndx_drawdown_52w, -3.5);
    const spxErp = (100 / Math.max(spxPe, 8)) - us10y; // %

    const csi300Pe = num(m.csi300_pe, 13.0);
    const cn10y = num(m.cn10y, 1.80);
    const csi300Erp = (100 / Math.max(csi300Pe, 6)) - cn10y; // %
    const csi300Pct5y = num(m.csi300_pct5y, 45);
    const hsiPct5y = num(m.hsi_pct5y, 42);
    const aShareTurnover = num(m.a_share_turnover_trillion, 1.55); // 万亿 RMB
    const aLimitDown = num(m.a_share_limit_down, 8);

    const dxy = num(m.dxy, 104.0);
    const usdjpy = num(m.usdjpy, 154.0);
    const usdjpyChg20d = num(m.usdjpy_chg20d, 0.5);
    const usdcny = num(m.usdcny, 7.22);
    const btcChg20d = num(m.btc_chg20d, 2.0);
    const iwmVsSpy20d = num(m.iwm_vs_spy_20d, -0.5);
    const xhbVsSpy20d = num(m.xhb_vs_spy_20d, -0.5);

    const vix = num(m.vix, 16.5);
    const vixPct5y = num(m.vix_pct5y, 40);
    const rspVsSpy60d = num(m.rsp_vs_spy_60d, -1.5);
    const dowDivergence = num(m.dow_divergence_pct, 2.0); // DJI 52w pos - DJT 52w pos (>8% = top divergence)
    const kqNiftyChg60d = num(m.kosdaq_nifty_chg60d, 0.0);
    const hyOas = num(m.hy_oas, 3.2); // %

    const gold = num(m.gold, 2650);
    const goldPct5y = num(m.gold_pct5y, 85);
    const goldChg20d = num(m.gold_chg20d, 1.5);
    const spxChg20d = num(m.spx_chg20d, 1.0);
    const aisc = 1550; // WGC global average AISC reference ($/oz)
    const goldToAisc = gold / aisc;
    const goldOilRatio = num(m.gold_oil_ratio, 37.0);
    const gvz = num(m.gvz, 17.5);
    const goldSpxCorr20d = num(m.gold_spx_corr20d, 0.15);

    // ---- DIMENSION 1: 利率与主权信用压力 (25%) ----
    const sUs10y = lerpScore(us10y, [[2.0, 12], [3.5, 35], [4.2, 56], [4.7, 82], [5.2, 96]]);
    const sUs30y = lerpScore(us30y, [[2.5, 14], [4.0, 40], [4.6, 62], [5.0, 88], [5.5, 98]]);
    let sCurve = 42;
    if (t10y2y < -0.3) sCurve = 78;
    else if (t10y2y < 0) sCurve = 72;
    else if (t10y2y <= 0.35) sCurve = 64; // Just un-inverted recession-lag watch window
    else if (t10y2y <= 1.2) sCurve = 38;
    else sCurve = 30;
    const sSovereign = clamp(
      lerpScore(debtToGdp, [[90, 25], [110, 52], [125, 76], [140, 92]]) * 0.5 +
      lerpScore(netIntToGdp, [[1.5, 20], [2.5, 48], [3.5, 78], [4.5, 95]]) * 0.5,
      10, 98
    );
    const dim1Score = Math.round(sUs10y * 0.35 + sUs30y * 0.30 + sCurve * 0.15 + sSovereign * 0.20);

    // ---- DIMENSION 2: 估值与股债性价比 ERP (25%) ----
    const sSpxErp = lerpScore(spxErp, [[-1.2, 94], [-0.3, 80], [0.8, 60], [2.0, 42], [3.5, 22], [5.0, 10]]);
    const sSpxPe = lerpScore(spxPe, [[15, 12], [18, 28], [20, 46], [24, 72], [28, 88], [31, 96]]);
    const sCsiErp = lerpScore(csi300Erp, [[1.5, 86], [3.0, 62], [4.5, 42], [5.8, 26], [7.0, 14]]);
    const dim2Score = Math.round((sSpxErp * 0.38 + sSpxPe * 0.27) + sCsiErp * 0.35);

    // ---- DIMENSION 3: 流动性与跨市场先行 (20%) ----
    const sDxy = lerpScore(dxy, [[92, 18], [98, 35], [103, 55], [107, 78], [112, 94]]);
    // Carry trade unwind stress when USD/JPY drops sharply in 20d
    const sYenStress = usdjpyChg20d < -4 ? 88 : (usdjpyChg20d < -2 ? 70 : (usdjpy > 158 ? 66 : 42));
    // Outer liquidity ring (BTC + IWM + XHB): sharp underperformance = early liquidity stress
    const outerComposite = (btcChg20d * 0.35) + (iwmVsSpy20d * 3.0) + (xhbVsSpy20d * 3.0);
    const sOuter = lerpScore(outerComposite, [[-20, 82], [-8, 66], [0, 50], [10, 42], [25, 62]]); // extremes both ways
    // A-share turnover anchor: <1.2T drought risk; 1.5-2.0T healthy; >2.6T overheated
    let sATurnover = 48;
    if (aShareTurnover < 1.0) sATurnover = 70;
    else if (aShareTurnover < 1.5) sATurnover = 60;
    else if (aShareTurnover <= 2.1) sATurnover = 42;
    else if (aShareTurnover <= 2.7) sATurnover = 68;
    else sATurnover = 85;
    const dim3Score = Math.round(sDxy * 0.32 + sYenStress * 0.23 + sOuter * 0.25 + sATurnover * 0.20);

    // ---- DIMENSION 4: 波动情绪与市场宽度 (20%) ----
    // Fed policy-filtered VIX rule (Doc 06)
    let sVix = 50;
    if (vix < 14) {
      sVix = 74; // Over-complacency
    } else if (vix < 20) {
      sVix = 52;
    } else if (vix < 26) {
      sVix = fedCycle === 'hike' ? 72 : 36;
    } else {
      // High panic: in rate-cut/hold cycle, contrarian bottom opportunity (low temp); in hike cycle, tightening hazard
      sVix = fedCycle === 'hike' ? 84 : 22;
    }
    // Breadth: RSP vs SPY 60d (negative means narrow mega-cap crowding)
    const sBreadth = lerpScore(rspVsSpy60d, [[-6, 80], [-2.5, 64], [0, 48], [3, 35]]);
    // Dow divergence penalty
    const sDow = dowDivergence > 8 ? 82 : (dowDivergence > 4 ? 62 : 42);
    // Credit spread (HY OAS)
    const sHy = lerpScore(hyOas, [[2.5, 70], [3.5, 50], [5.0, 32], [7.0, 20]]); // ultra-tight OAS = complacency
    const dim4Score = Math.round(sVix * 0.35 + sBreadth * 0.25 + sDow * 0.20 + sHy * 0.20);

    // ---- DIMENSION 5: 黄金避险与制度日历修正 (10%) ----
    // Gold crisis stage detection
    let goldCrisisStage = 'normal';
    let goldCrisisLabel = '常态定价（通胀/信用主线）';
    let sGoldCrisis = 48;
    if (spxChg20d < -4 && goldChg20d < -2 && goldSpxCorr20d > 0.35) {
      goldCrisisStage = 'stage1_crunch';
      goldCrisisLabel = '危机上半场（流动性挤兑·股金同跌）';
      sGoldCrisis = 86;
    } else if (spxChg20d < -3 && goldChg20d > 1.5) {
      goldCrisisStage = 'stage2_decouple';
      goldCrisisLabel = '危机下半场（股金分家·避险溢价释放）';
      sGoldCrisis = 62;
    } else if (tips10y > 1.8 && goldChg20d > 2.5) {
      goldCrisisStage = 'credit_decouple';
      goldCrisisLabel = '实际利率脱钩走强（主权信用对冲主线）';
      sGoldCrisis = 68;
    }
    const dim5Score = Math.round(sGoldCrisis * 0.55 + calendar.score * 0.45);

    // ---- GLOBAL MACRO RISK TEMPERATURE (0-100°) ----
    const globalTemp = clamp(
      Math.round(dim1Score * 0.25 + dim2Score * 0.25 + dim3Score * 0.20 + dim4Score * 0.20 + dim5Score * 0.10),
      5, 98
    );

    // ---- 4 INDEPENDENT ASSET THERMOMETERS (0-100°) ----
    // 1. US Equities Thermometer
    const sUsDd = lerpScore(spxDrawdown, [[-20, 12], [-10, 28], [-6.5, 40], [-2, 66], [0, 78]]);
    const usTemp = clamp(
      Math.round(sSpxErp * 0.28 + sSpxPe * 0.22 + sUs10y * 0.16 + sBreadth * 0.14 + sVix * 0.10 + sUsDd * 0.10),
      5, 98
    );

    // 2. CN & HK Equities Thermometer
    const sCsiPos = lerpScore(csi300Pct5y, [[10, 15], [35, 34], [55, 52], [80, 76], [95, 92]]);
    const sHsiPos = lerpScore(hsiPct5y, [[10, 15], [35, 34], [55, 52], [80, 76], [95, 92]]);
    const sLimit = aLimitDown > 30 ? 22 : (aLimitDown < 10 ? 52 : 38);
    const cnHkTemp = clamp(
      Math.round(sCsiErp * 0.35 + sCsiPos * 0.25 + sHsiPos * 0.20 + sATurnover * 0.10 + sLimit * 0.10),
      5, 98
    );

    // 3. Gold & Precious Metals Thermometer (short-term crowding vs long-term cost anchor)
    const sGoldAisc = lerpScore(goldToAisc, [[1.05, 12], [1.3, 30], [1.65, 55], [2.0, 78], [2.4, 92]]);
    const sGoldPct = lerpScore(goldPct5y, [[15, 16], [40, 38], [65, 58], [85, 76], [98, 88]]);
    const sGvz = lerpScore(gvz, [[11, 42], [16, 52], [22, 68], [30, 82]]);
    const sGoldOil = lerpScore(goldOilRatio, [[18, 25], [28, 45], [38, 62], [48, 76]]);
    // Decoupling / safe-haven tailwind moderates crowding slightly when crisis Stage 2 is active
    const stageAdj = goldCrisisStage === 'stage2_decouple' ? -8 : (goldCrisisStage === 'stage1_crunch' ? 6 : 0);
    const goldTemp = clamp(
      Math.round(sGoldAisc * 0.38 + sGoldPct * 0.32 + sGvz * 0.15 + sGoldOil * 0.15 + stageAdj),
      5, 98
    );

    // 4. US Treasury & Cash Defense Temperature (Price Heat: low temp = high yield = cheap bond = high allocation attractiveness)
    const sBondPriceHeat = lerpScore(us10y, [[1.5, 90], [2.5, 74], [3.5, 55], [4.2, 38], [4.7, 24], [5.2, 16]]);
    const sRealYieldValue = lerpScore(tips10y, [[0.0, 85], [1.0, 62], [1.8, 38], [2.3, 24], [2.8, 15]]);
    const bondTemp = clamp(Math.round(sBondPriceHeat * 0.60 + sRealYieldValue * 0.40), 5, 98);

    const dimensions = [
      {
        id: 'rates_credit',
        name: '利率与主权信用压力',
        weight: 25,
        score: dim1Score,
        zone: getZone(dim1Score),
        formula: '0.35×US10Y + 0.30×US30Y + 0.15×(10Y-2Y形态) + 0.20×主权债务压力',
        summary: `10Y美债 ${us10y.toFixed(2)}%（4.7%警戒），30Y ${us30y.toFixed(2)}%（5.0%杀估值线），10Y-2Y利差 ${t10y2y >= 0 ? '+' : ''}${t10y2y.toFixed(2)}%，美债/GDP ${debtToGdp.toFixed(1)}%。`
      },
      {
        id: 'valuation_erp',
        name: '估值与股债性价比 (ERP)',
        weight: 25,
        score: dim2Score,
        zone: getZone(dim2Score),
        formula: '0.38×标普ERP + 0.27×标普PE + 0.35×沪深300ERP（1/PE − 10Y国债）',
        summary: `标普500 ERP ${spxErp >= 0 ? '+' : ''}${spxErp.toFixed(2)}%（PE ${spxPe.toFixed(1)}x）；沪深300 ERP +${csi300Erp.toFixed(2)}%（PE ${csi300Pe.toFixed(1)}x vs 中债10Y ${cn10y.toFixed(2)}%）。`
      },
      {
        id: 'liquidity_leading',
        name: '流动性与跨市场先行',
        weight: 20,
        score: dim3Score,
        zone: getZone(dim3Score),
        formula: '0.32×DXY美元 + 0.23×日元套息压力 + 0.25×外圈先行(BTC/IWM/XHB) + 0.20×A股成交锚',
        summary: `DXY ${dxy.toFixed(2)}，USD/JPY ${usdjpy.toFixed(1)}（20日${usdjpyChg20d >= 0 ? '+' : ''}${usdjpyChg20d.toFixed(1)}%），A股日成交额约 ${aShareTurnover.toFixed(2)} 万亿（1.5万亿锚）。`
      },
      {
        id: 'volatility_breadth',
        name: '波动情绪与市场宽度',
        weight: 20,
        score: dim4Score,
        zone: getZone(dim4Score),
        formula: '0.35×VIX(政策周期过滤) + 0.25×RSP/SPY宽度 + 0.20×道氏工业运输背离 + 0.20×信用利差',
        summary: `VIX ${vix.toFixed(1)}（5年${Math.round(vixPct5y)}%分位·${fedCycle === 'hike' ? '加息期' : fedCycle === 'cut' ? '降息期' : '维持期'}），RSP/SPY 60日差 ${rspVsSpy60d >= 0 ? '+' : ''}${rspVsSpy60d.toFixed(1)}%，道氏背离度 ${dowDivergence.toFixed(1)}%。`
      },
      {
        id: 'gold_calendar',
        name: '黄金避险与制度日历',
        weight: 10,
        score: dim5Score,
        zone: getZone(dim5Score),
        formula: '0.55×黄金危机上下半场状态 + 0.45×美/A股当前制度日历压力',
        summary: `${goldCrisisLabel}；金油比 ${goldOilRatio.toFixed(1)}；日历窗口：${calendar.events[0].title}。`
      }
    ];

    const assets = [
      {
        id: 'us_equity',
        name: '美股权益',
        subtitle: 'SPX / NDX / 科技与宽基',
        temp: usTemp,
        zone: getZone(usTemp),
        action: getAssetActionTag(usTemp, false),
        keyMetrics: [
          { label: '标普 ERP', value: `${spxErp >= 0 ? '+' : ''}${spxErp.toFixed(2)}%` },
          { label: '标普距高点', value: `${spxDrawdown.toFixed(1)}%` },
          { label: '纳指距高点', value: `${ndxDrawdown.toFixed(1)}%` },
          { label: 'RSP/SPY宽度', value: `${rspVsSpy60d >= 0 ? '+' : ''}${rspVsSpy60d.toFixed(1)}%` }
        ],
        note: spxDrawdown <= -6.5
          ? `标普已回撤 ${Math.abs(spxDrawdown).toFixed(1)}%（触发 ≥6.5% 左侧金字塔首档观察线），可结合 VIX 与美联储周期评估分批节奏。`
          : `标普距 52 周高点回撤 ${Math.abs(spxDrawdown).toFixed(1)}%（未触及 -6.5% 宽基左侧首档），严控追高并关注 10Y/30Y 美债折现率压力。`
      },
      {
        id: 'cn_hk_equity',
        name: 'A股与港股',
        subtitle: '沪深300 / 恒指 / 红利宽基',
        temp: cnHkTemp,
        zone: getZone(cnHkTemp),
        action: getAssetActionTag(cnHkTemp, false),
        keyMetrics: [
          { label: '沪深300 ERP', value: `+${csi300Erp.toFixed(2)}%` },
          { label: 'A股成交额', value: `${aShareTurnover.toFixed(2)}万亿` },
          { label: '跌停家数', value: `${Math.round(aLimitDown)}家` },
          { label: '中债10Y', value: `${cn10y.toFixed(2)}%` }
        ],
        note: aShareTurnover < 1.5
          ? `成交额低于 1.5 万亿锚，存量博弈特征明显，优先依托高股息红利与宽基低估值 ERP（+${csi300Erp.toFixed(2)}%）防守，规避无业绩小微盘。`
          : `成交额维持 1.5 万亿锚上方，叠加沪深300 股债利差 +${csi300Erp.toFixed(2)}% 具备跨资产性价比，保持稳健分批配置节奏。`
      },
      {
        id: 'gold',
        name: '黄金贵金属',
        subtitle: 'XAU / 实际金价 / 信用对冲',
        temp: goldTemp,
        zone: getZone(goldTemp),
        action: getAssetActionTag(goldTemp, false),
        keyMetrics: [
          { label: '现货/期金', value: `$${Math.round(gold)}` },
          { label: '金价/AISC底', value: `${goldToAisc.toFixed(2)}x` },
          { label: '金油比', value: `${goldOilRatio.toFixed(1)}` },
          { label: '黄金波动率GVZ', value: `${gvz.toFixed(1)}` }
        ],
        note: `${goldCrisisLabel}。金价相对全球矿企平均 AISC($1,550) 溢价 ${((goldToAisc - 1) * 100).toFixed(0)}%，${goldTemp >= 70 ? '短期情绪偏热切忌一次性追高，宜借回调或股金分家信号分批配置。' : '处于合理配置区间，发挥主权债务与通胀对冲压舱石作用。'}`
      },
      {
        id: 'bonds_cash',
        name: '美债与防御现金',
        subtitle: 'SGOV短债 / TLT久期 / 现金垫',
        temp: bondTemp,
        zone: getZone(bondTemp),
        action: getAssetActionTag(bondTemp, true),
        keyMetrics: [
          { label: '10Y 美债', value: `${us10y.toFixed(2)}%` },
          { label: '10Y TIPS实际', value: `${tips10y.toFixed(2)}%` },
          { label: '10Y-2Y利差', value: `${t10y2y >= 0 ? '+' : ''}${t10y2y.toFixed(2)}%` },
          { label: '防御定位', value: us10y >= 4.4 ? '高票息保护' : '短债为主' }
        ],
        note: `债券温度越低代表收益率越高、价格越便宜。当前 10Y 实际利率 ${tips10y.toFixed(2)}%，${us10y >= 4.4 ? '无风险票息保护极强，短债(SGOV/BIL)与中长久期阶梯配置兼具收益与危机保护。' : '建议以高流动性短债现金为主，长债(TLT)仅作衰退对冲卫星。'}`
      }
    ];

    return {
      globalTemp,
      globalZone: getZone(globalTemp),
      dimensions,
      assets,
      derived: {
        spxErp,
        csi300Erp,
        goldToAisc,
        goldCrisisStage,
        goldCrisisLabel,
        fedCycle,
        spxDrawdown,
        ndxDrawdown,
        aShareTurnover,
        aLimitDown,
        us10y,
        us30y,
        t10y2y,
        tips10y,
        dxy,
        usdjpy,
        usdjpyChg20d,
        vix,
        dowDivergence,
        rspVsSpy60d,
        debtToGdp,
        netIntToGdp,
        gold,
        goldOilRatio
      },
      calendar
    };
  }

  /**
   * 3. 六大跨资产因果连锁反应引擎（实时亮灯监测 + 交互推演沙盘）
   */
  function evaluateCausalChains(data, thermo) {
    const d = thermo.derived;

    const chains = [
      {
        id: 'fed_treasury',
        title: '链路 1 · 美联储利率与美债 4.7%/5.0% 折现冲击链',
        sourceDocs: '文档 01/02/04/06/07/08',
        liveStatus: (d.us10y >= 4.7 || d.us30y >= 5.0) ? 'alert' : (d.us10y >= 4.35 || d.us30y >= 4.65 ? 'watch' : 'calm'),
        liveReading: `10Y ${d.us10y.toFixed(2)}% / 30Y ${d.us30y.toFixed(2)}% / 10Y-2Y ${d.t10y2y >= 0 ? '+' : ''}${d.t10y2y.toFixed(2)}%`,
        activeStageIndex: (d.us30y >= 5.0 || d.us10y >= 4.7) ? 2 : (d.us10y >= 4.35 ? 1 : 0),
        stages: [
          { step: '① 源头触发', label: '通胀黏性 / 强就业 / 财政天量发债', detail: '推迟美联储降息路径或抬升期限溢价' },
          { step: '② 利率突破', label: '10Y 逼近 4.7% · 30Y 冲击 5.0%', detail: '触发 1.5 万亿美债基差套利基金去杠杆与 DCF 折现率飙升' },
          { step: '③ 资产杀伤', label: '美股长久期科技估值压缩、ERP 转负', detail: '高估值成长股领跌，外圈流动性资产(BTC/罗素2000)率先失血' },
          { step: '④ 政策反转', label: '债市波动逼出政策缓和 / 鸽派转向', detail: '外圈 BTC / XHB / IWM 率先企稳，标志流动性拐点确立' }
        ],
        impacts: {
          us_equity: { dir: '承压', text: '长久期科技股杀估值，ERP 压缩；待 10Y 回落或政策转向后左侧分批' },
          cn_hk_equity: { dir: '分化', text: '港股受离岸美元贴现率压制，A股高股息相对抗跌' },
          gold: { dir: '先抑后扬', text: '实际利率冲高短线压制金价，但若触发财政/信用担忧则逆势脱钩' },
          bonds_cash: { dir: '短债受益', text: 'SGOV/短债票息丰厚；10Y>4.7% 区域长债左侧配置赔率显著放大' }
        },
        ruleAction: '严守 10Y 4.7% / 30Y 5.0% 双红线：突破时停止追高美股科技，提高短债现金占比，等待外圈先行指标(BTC/IWM)止跌信号。'
      },
      {
        id: 'geo_energy_gold',
        title: '链路 2 · 地缘能源冲击 → 二次通胀 → 黄金危机上下半场',
        sourceDocs: '文档 02/03/04/05/06/08',
        liveStatus: d.goldCrisisStage === 'stage1_crunch' ? 'alert' : (d.goldCrisisStage !== 'normal' || d.goldOilRatio > 42 ? 'watch' : 'calm'),
        liveReading: `${d.goldCrisisLabel} · 金油比 ${d.goldOilRatio.toFixed(1)}`,
        activeStageIndex: d.goldCrisisStage === 'stage1_crunch' ? 1 : (d.goldCrisisStage === 'stage2_decouple' ? 2 : 0),
        stages: [
          { step: '① 危机爆发', label: '地缘冲突 / 能源供给中断 / 油价急涨', detail: '二次通胀预期升温，风险偏好骤降' },
          { step: '② 危机上半场', label: '流动性挤兑：美股与黄金同步下跌', detail: '机构抛售高流动性黄金补保证金（Margin Call）→ 现金为王' },
          { step: '③ 危机下半场', label: '15–20 交易日后“股金分家”', detail: '恐慌消化或央行宽松预期启动，股市续弱而黄金企稳独自走强' },
          { step: '④ 通胀四棒轮动', label: '贵金属 → 工业金属(铜) → 能源化工 → 农产品', detail: '实体成本推动型通胀沿产业链逐级扩散' }
        ],
        impacts: {
          us_equity: { dir: '承压', text: '油价推升通胀压制降息预期，企业毛利与消费双重受损' },
          cn_hk_equity: { dir: '结构分化', text: '上游能源资源与高股息受益，中下游制造与消费承压' },
          gold: { dir: '上半场跌·下半场强', text: '绝不在股金同跌瞬间盲目抄底，等“股跌金稳”分家信号切入' },
          bonds_cash: { dir: '上半场现金为王', text: '危机初期短债/美元现金是最稳避风港，通胀降温后切入长债' }
        },
        ruleAction: '识别危机所处半场：股金同跌守住 30% 现金底仓；一旦出现“股市续跌而黄金连续企稳反弹”分家信号，果断增配黄金。'
      },
      {
        id: 'dxy_yen_carry',
        title: '链路 3 · 美元指数与日元套息平仓（Carry Trade Unwind）',
        sourceDocs: '文档 03/05/08/10',
        liveStatus: (d.usdjpyChg20d < -3.5 || d.dxy >= 107) ? 'alert' : (d.usdjpyChg20d < -1.8 || d.dxy >= 104 ? 'watch' : 'calm'),
        liveReading: `DXY ${d.dxy.toFixed(2)} · USD/JPY ${d.usdjpy.toFixed(1)}（20日 ${d.usdjpyChg20d >= 0 ? '+' : ''}${d.usdjpyChg20d.toFixed(1)}%）`,
        activeStageIndex: d.usdjpyChg20d < -3.5 ? 2 : (d.dxy >= 105 ? 1 : 0),
        stages: [
          { step: '① 利差变动', label: '日本央行鹰派加息 或 美联储转向降息', detail: '美日无风险利差快速收窄，套息借贷成本陡增' },
          { step: '② 汇率突变', label: '日元短期急升（USD/JPY 20 日跌幅超 3–4%）', detail: '杠杆套息盘出现汇兑与资产双杀亏损' },
          { step: '③ 强制平仓', label: '全球高 Beta 风险资产无差别抽血', detail: '美股科技、日股、新兴市场与加密同步流动性急跌' },
          { step: '④ 美元强弱切换', label: 'DXY 走弱后非美资产迎来流动性修复', detail: '平仓冲击出清后，弱美元反而利好港股、新兴市场与黄金' }
        ],
        impacts: {
          us_equity: { dir: '急跌冲击', text: '纳指与高弹性科技股是日元套息核心头寸，平仓期易现闪崩' },
          cn_hk_equity: { dir: '先跌后修复', text: '短期受全球去杠杆波及，但若演变为美元走弱则利好港股回流' },
          gold: { dir: '中期利好', text: '利差收敛与弱美元降低持有黄金的机会成本' },
          bonds_cash: { dir: '避险受益', text: '去杠杆阶段美债与现金发挥核心避险缓冲作用' }
        },
        ruleAction: '紧盯 USD/JPY 20 日变幅：一旦单月急跌超 3.5%，立即停止加杠杆或追高美股科技，等待 VIX 峰值与平仓盘出清。'
      },
      {
        id: 'cn_credit_turnover',
        title: '链路 4 · 中国信用周期、货币流通速度与 A 股 1.5 万亿成交锚',
        sourceDocs: '文档 03/04/05/06/11',
        liveStatus: (d.aShareTurnover < 1.35 || d.aLimitDown >= 25) ? 'alert' : (d.aShareTurnover < 1.55 ? 'watch' : 'calm'),
        liveReading: `A股成交额 ${d.aShareTurnover.toFixed(2)}万亿 · 跌停 ${Math.round(d.aLimitDown)}家 · 沪深300 ERP +${d.csi300Erp.toFixed(2)}%`,
        activeStageIndex: d.aShareTurnover < 1.5 ? 2 : 1,
        stages: [
          { step: '① 信用与流速', label: '广义 M2 扩张但货币流通速度 V 偏低', detail: '居民与企业资产负债表修复期，无风险国债收益率维持低位' },
          { step: '② 成交额门槛', label: '全市场成交额 1.5 万亿分水岭', detail: '高于 1.5–2.0 万亿风格活跃；跌破 1.5 万亿进入存量防守博弈' },
          { step: '③ 生态分化', label: '红利低波防守 vs 缩量后期小微盘流动性失血', detail: '险资与长钱锁定高股息央国企，缩量尾声谨防小票补跌与年报雷' },
          { step: '④ 出清确认', label: '跌停 < 10 家 + 大盘 3 日不新低', detail: '叠加高股债利差 ERP 历史高位，构成稳健宽基左侧+右侧共振买点' }
        ],
        impacts: {
          us_equity: { dir: '低相关', text: '与 A 股内生流动性相关性弱，主要通过全球制造供应链传导' },
          cn_hk_equity: { dir: '核心主导', text: '成交额 <1.5 万亿坚守红利与沪深300/港股央国企，严避业绩瑕疵小票' },
          gold: { dir: '需求支撑', text: '国内低无风险利率环境提升黄金配置与保值需求' },
          bonds_cash: { dir: '中债稳健', text: '低通胀与低货币流速下国债具备稳定底仓保护价值' }
        },
        ruleAction: '以 1.5 万亿成交额和 10 家跌停为双阀门：缩量期坚持“红利+宽基+国债”防守，12–1 月与 3–4 月坚决远离无净现金支撑的小微盘。'
      },
      {
        id: 'ai_capex_breadth',
        title: '链路 5 · AI 资本开支四象限与美股宽度/财富效应负反馈',
        sourceDocs: '文档 01/04/05/06',
        liveStatus: (d.dowDivergence >= 8 || d.rspVsSpy60d <= -4.5) ? 'alert' : (d.dowDivergence >= 4 || d.rspVsSpy60d <= -2.0 ? 'watch' : 'calm'),
        liveReading: `RSP/SPY 60日 ${d.rspVsSpy60d >= 0 ? '+' : ''}${d.rspVsSpy60d.toFixed(1)}% · 道氏背离度 ${d.dowDivergence.toFixed(1)}%`,
        activeStageIndex: d.dowDivergence >= 8 ? 2 : (d.rspVsSpy60d <= -2 ? 1 : 0),
        stages: [
          { step: '① 资本开支', label: '科技巨头高强度 AI CapEx 驱动盈利超预期', detail: '标普 EPS 增量高度集中于少数科技龙头（硬件四象限Ⅰ/Ⅱ期）' },
          { step: '② 宽度背离', label: 'RSP/SPY 走弱 + 道氏工业/运输指数顶背离', detail: '非 AI 实体经济（物流/等权板块）未能同步验证高位繁荣' },
          { step: '③ 周期证伪', label: 'AI 硬件滑入第Ⅲ/Ⅳ象限（减速+降毛利+累库）', detail: '高 Forward PE（>25–30x）遭遇 EPS 下修与戴维斯双杀' },
          { step: '④ 财富负反馈', label: '美股大跌 → 美国家庭净资产缩水 → 消费转弱', detail: '反向拖累实体经济与企业盈利，直至估值回落至 16–18x 强支撑区' }
        ],
        impacts: {
          us_equity: { dir: '结构高危', text: '宽度恶化期降低单一科技集中度，切向标普等权/标普宽基与现金缓冲' },
          cn_hk_equity: { dir: '链条联动', text: '海外算力硬件链承压，但低估值内需红利相对免疫' },
          gold: { dir: '避险受益', text: '若触发美股财富效应衰退，降息预期升温推动黄金走强' },
          bonds_cash: { dir: '长债弹性', text: '增长担忧取代通胀担忧时，长久期美债(TLT)重现对冲威力' }
        },
        ruleAction: '用 RSP/SPY 与道氏运输指数(DJT)交叉核验美股质量：若出现显著顶背离且标普 PE > 24x，不加仓高估值单票，坚守金字塔现金底仓。'
      },
      {
        id: 'sovereign_debt_gold',
        title: '链路 6 · 美国主权债务不可持续性与美元信用对冲链',
        sourceDocs: '文档 02/05/06/11',
        liveStatus: (d.debtToGdp >= 120 && d.netIntToGdp >= 3.0) ? 'watch' : 'calm',
        liveReading: `美债/GDP ${d.debtToGdp.toFixed(1)}% · 净利息/GDP ${d.netIntToGdp.toFixed(2)}% · 金价/AISC ${d.goldToAisc.toFixed(2)}x`,
        activeStageIndex: d.debtToGdp >= 120 ? 1 : 0,
        stages: [
          { step: '① 财政扩张', label: '美国国债规模持续攀升，赤字结构性固化', detail: '联邦债务/GDP 长期高于 120%，存量债务平均久期仅约 5.7 年' },
          { step: '② 利息挤压', label: '政府净利息支出/GDP 向名义增速逼近', detail: '高利率环境下再融资滚雪球，检验财政可持续性 r < g 边界' },
          { step: '③ 储备再平衡', label: '全球央行多元储备，增持无主权信用风险的黄金', detail: '黄金出现“顶着高实际利率与强美元依然坚挺”的脱钩定价特征' },
          { step: '④ 逻辑证伪条件', label: '黄金长期看空的两个硬前提', detail: '仅当主要顺差国重回大额增持美债 + 美国财政赤字实质性收缩时逻辑逆转' }
        ],
        impacts: {
          us_equity: { dir: '名义支撑/波动加大', text: '宽财政短期托底名义盈利，但长期推高长端美债期限溢价' },
          cn_hk_equity: { dir: '中性偏正', text: '美元信用边际分散利好全球非美低估核心资产重估' },
          gold: { dir: '长期核心多头', text: '宽财政+债务货币化预期最干净的宏观验证器，配置底仓不动摇' },
          bonds_cash: { dir: '久期分化', text: '长债受财政供给与期限溢价压制，稳健配置优先短中久期国债' }
        },
        ruleAction: '只要美债净利息率高企且财政未实质性紧缩，即维持黄金战略底仓（永久组合基准 25%）；短期偏热仅控买点、不清空底仓。'
      }
    ];

    return chains;
  }

  /**
   * 4. 全球权威财经新闻与政策事件四级自动拆解引擎
   */
  const NEWS_RULES = [
    {
      id: 'fed_policy',
      tag: '美联储与利率政策',
      keywords: /\b(fed|fomc|powell|federal reserve|rate cut|rate hike|interest rate|hawkish|dovish|quantitative|balance sheet|monetary policy)\b|美联储|降息|加息|鲍威尔|利率决议|鹰派|鸽派|缩表|央行/i,
      hawkish: /\b(hike|hawkish|higher for longer|hold steady|hot|sticky|delay|tighten|pause)\b|鹰派|加息|维持高利率|推迟降息|收紧|顽固/i,
      dovish: /\b(cut|dovish|ease|easing|stimulus|lower rate|pivot|support)\b|鸽派|降息|宽松|转向|降准|流动性投放/i,
      stage1: (tone) => tone === 'hawkish' ? '货币政策预期偏紧，联邦基金期货推迟宽松定价，短长端美债收益率承压上行。' : '货币政策边际转松，无风险折现率下行预期打开风险资产估值空间。',
      impacts: (tone) => tone === 'hawkish'
        ? { us_equity: '承压（长久期估值压缩）', cn_hk_equity: '偏弱（离岸流动性受抑）', gold: '短线承压（实际利率抬升）', bonds_cash: '短债受益/长债承压' }
        : { us_equity: '利多（折现率回落）', cn_hk_equity: '利多（汇率约束缓解）', gold: '利多（机会成本下降）', bonds_cash: '长债价格受益' },
      ruleLink: (tone, d) => tone === 'hawkish'
        ? `对照文档利率红线：实时监测 10Y 美债（当前 ${d.us10y.toFixed(2)}%）是否逼近 4.7% 警戒线；若处于加息/强鹰期，VIX 飙升抄底胜率极低，切勿盲目接飞刀。`
        : `对照文档流动性圈层规则：宽松预期确立时，先观察外圈高敏感资产（BTC、罗素2000、房屋建筑商）是否率先放量企稳确认。`
    },
    {
      id: 'treasury_fiscal',
      tag: '美债与主权财政',
      keywords: /\b(treasury|bond yield|10-year|30-year|deficit|national debt|fiscal|auction|sovereign|tariff|trade war)\b|美债|国债收益率|赤字|主权债务|财政部|发债|关税|贸易战/i,
      hawkish: /\b(surge|spike|jump|5%|deficit|tariff|weak auction|selloff|sell-off|soar)\b|飙升|突破|赤字扩大|加征关税|拍卖遇冷|抛售/i,
      dovish: /\b(fall|drop|ease|rally|strong demand|deal|truce|cut tariff)\b|回落|缓和|协议|需求强劲|下调/i,
      stage1: (tone) => tone === 'hawkish' ? '长端美债供给或关税通胀担忧推升期限溢价，直接冲击全球资产锚定利率。' : '财政或贸易摩擦担忧缓和，长端期限溢价回落，金融条件边际放松。',
      impacts: (tone) => tone === 'hawkish'
        ? { us_equity: '承压（估值与成本双压）', cn_hk_equity: '分化（出口链承压/内需红利抗跌）', gold: '中期利多（信用与避险对冲）', bonds_cash: '短债避险/长债波动' }
        : { us_equity: '利多（风险溢价修复）', cn_hk_equity: '利多（外需与估值修复）', gold: '短线回吐避险溢价', bonds_cash: '长债温和修复' },
      ruleLink: (tone, d) => `关联链路 1 & 6：当前 30Y 美债 ${d.us30y.toFixed(2)}%（5.0%警戒）、美债/GDP ${d.debtToGdp.toFixed(1)}%。高赤字与关税反复均强化“短债现金 + 黄金底仓”的双重防守价值。`
    },
    {
      id: 'inflation_jobs',
      tag: '通胀与就业数据',
      keywords: /\b(cpi|pce|inflation|payroll|nonfarm|jobs|unemployment|wage|gdp|recession|retail sales|pmi)\b|通胀|CPI|PCE|非农|就业|失业率|时薪|衰退|GDP|PMI|社融/i,
      hawkish: /\b(hotter|above|beats|rise|accelerate|stronger|sticky|rebound)\b|超预期|反弹|升温|强劲|高于预期/i,
      dovish: /\b(cool|cooler|slow|miss|below|fall|weak|recession|contraction)\b|降温|低于预期|放缓|走弱|收缩|疲软/i,
      stage1: (tone) => tone === 'hawkish' ? '名义增长或通胀黏性超预期，压制降息定价、推升美元与短端利率。' : '通胀降温或就业放缓需甄别“温和软着陆”还是“衰退急刹车”（看核心私营就业3M均值与时薪）。',
      impacts: (tone) => tone === 'hawkish'
        ? { us_equity: '震荡分化（盈利稳但利率压）', cn_hk_equity: '微承压（强美元扰动）', gold: '先抑后稳（看实际利率）', bonds_cash: '债券收益率上行' }
        : { us_equity: '看衰退程度（软着陆利多/衰退利空）', cn_hk_equity: '中性偏暖（降息空间打开）', gold: '利多（降息+衰退避险）', bonds_cash: '利多（长久期国债走强）' },
      ruleLink: () => `对照文档 05 非农与通胀校验规则：不盲信单月headline初值（小样本顺周期修订误差大），重点核对核心私营 3 个月均线与平均时薪同比趋势。`
    },
    {
      id: 'geo_energy',
      tag: '地缘冲突与大宗能源',
      keywords: /\b(oil|crude|opec|middle east|iran|hormuz|ukraine|russia|war|conflict|sanction|copper|silver|commodity|energy)\b|原油|油价|地缘|冲突|中东|海峡|制裁|黄金|期金|白银|期银|期铜|沪铜|铜价|大宗商品|OPEC/i,
      hawkish: /\b(attack|strike|surge|jump|escalat|block|cut output|shortage|war|tension)\b|升级|冲突|飙升|断供|减产|紧缺|袭击/i,
      dovish: /\b(ceasefire|peace|talks|increase output|glut|drop|slump)\b|停火|谈判|增产|回落|缓和/i,
      stage1: (tone) => tone === 'hawkish' ? '供给端冲击推高原油与运输成本，可能引发二次通胀并触发全球金融去杠杆。' : '能源供给风险缓和，通胀尾部压力释放，利好中下游制造与全球风险偏好。',
      impacts: (tone) => tone === 'hawkish'
        ? { us_equity: '承压（滞胀担忧）', cn_hk_equity: '上游资源强/中下游承压', gold: '上半场防同跌·下半场看分家', bonds_cash: '现金短债优先' }
        : { us_equity: '利多（通胀压力减退）', cn_hk_equity: '利多（成本回落）', gold: '避险溢价小幅回吐', bonds_cash: '长债压力减轻' },
      ruleLink: () => `严格执行文档 02/06 黄金危机上下半场纪律：冲突爆发瞬间若出现股金同跌，按兵不动保现金；待 15–20 交易日内出现“股跌金涨”分家信号再加仓。`
    },
    {
      id: 'fx_global_cb',
      tag: '汇率与全球央行',
      keywords: /\b(ecb|boj|bank of japan|yen|dollar|dxy|yuan|rmb|euro|currency|fx|carry trade|imf|pboc)\b|欧央行|日本央行|日元|美元指数|人民币|汇率|套息|外汇|IMF/i,
      hawkish: /\b(boj hike|yen surge|dollar surge|intervention|tighten|warn)\b|日银加息|日元急升|汇率干预|美元走强|收紧/i,
      dovish: /\b(cut|ease|weaken|stimulus|liquidity)\b|降息|宽松|走弱|注入流动性/i,
      stage1: () => '主要央行政策分化通过利差与汇率重塑跨国资本流向，影响离岸流动性与新兴市场估值。',
      impacts: (tone) => tone === 'hawkish'
        ? { us_equity: '警惕日元套息平仓冲击', cn_hk_equity: '强美元压制港股流动', gold: '短线受强美元压制', bonds_cash: '美元现金防御占优' }
        : { us_equity: '温和利多', cn_hk_equity: '弱美元利好资金回流', gold: '利多（法币集体宽松）', bonds_cash: '中性偏暖' },
      ruleLink: (tone, d) => `关联链路 3：实时盯防 USD/JPY（当前 ${d.usdjpy.toFixed(1)}）与 DXY（${d.dxy.toFixed(2)}），警惕套息资金反向平仓对高 Beta 科技股的同步抽血。`
    },
    {
      id: 'china_macro',
      tag: '中国政策与 A/港股',
      keywords: /\b(china|beijing|pboc|hang seng|csi|hong kong|stimulus|property|yuan)\b|中国|央行|降准|政治局|财政|A股|港股|沪深|恒生|红利|地产|化债|统计局|证监会/i,
      hawkish: /\b(crackdown|slump|deflation|weak|slowdown|restrict|drop)\b|收紧|走弱|承压|通缩|不及预期|回落/i,
      dovish: /\b(stimulus|boost|support|cut rrr|reform|rally|dividend|buyback)\b|刺激|降准|支持|化债|分红|回购|利好|大涨|扩内需/i,
      stage1: (tone) => tone === 'dovish' ? '国内宏观政策发力改善信用与盈利预期，提升外资回流与 A 股风险偏好。' : '内需或信用数据偏弱强化低利率预期，资金继续向确定性高股息与国债收敛。',
      impacts: (tone) => tone === 'dovish'
        ? { us_equity: '中性（中概与全球周期微受益）', cn_hk_equity: '直接利多（估值修复）', gold: '中性偏暖', bonds_cash: '中债短线止盈波动' }
        : { us_equity: '中性', cn_hk_equity: '防守转向红利低波', gold: '避险与保值需求稳健', bonds_cash: '中债延续配置价值' },
      ruleLink: (tone, d) => `对照文档 03/05 政策级别与成交锚：识别政策规格（政治局会议最高），并结合 A 股日成交额（当前 ${d.aShareTurnover.toFixed(2)} 万亿 vs 1.5 万亿锚）确认资金是否真实进场。`
    },
    {
      id: 'ai_tech_earnings',
      tag: 'AI 算力与科技财报',
      keywords: /\b(ai|nvidia|apple|microsoft|google|alphabet|meta|amazon|semiconductor|chip|capex|earnings|tech|nasdaq|openai|anthropic)\b|AI|人工智能|英伟达|算力|芯片|半导体|资本开支|财报|科技股|纳指/i,
      hawkish: /\b(miss|cut guidance|slowdown|margin squeeze|oversupply|antitrust|bubble|selloff)\b|不及预期|下调指引|毛利下滑|泡沫|监管|抛售|过剩/i,
      dovish: /\b(beat|surge|record|expand|capex|demand|upgrade|breakthrough)\b|超预期|新高|需求强劲|上调|突破|扩产/i,
      stage1: (tone) => tone === 'dovish' ? '头部科技盈利与资本开支继续印证 AI 景气周期，强化纳斯达克核心盈利支撑。' : 'AI 盈利增速放缓或毛利受压触发高估值科技股预期重估，需核验硬件库存周期象限。',
      impacts: (tone) => tone === 'dovish'
        ? { us_equity: '利多（科技主导 EPS 上修）', cn_hk_equity: '科技/算力链映射活跃', gold: '中性（风险偏好抬升）', bonds_cash: '中性' }
        : { us_equity: '显著承压（权重杀估值）', cn_hk_equity: '科技映射回调/红利占优', gold: '避险资金回流', bonds_cash: '美债防御价值上升' },
      ruleLink: () => `对照文档 05 AI 硬件四象限与文档 01 财报六要素：重点核查毛利率、自由现金流与库存增速，谨防“营收减速 + 毛利下滑 + 累库”的第Ⅲ/Ⅳ象限拐点。`
    }
  ];

  function compactDir(text) {
    if (!text) return { label: '中性', cls: 'flat' };
    if (/承压|杀估值|急跌|偏弱|抽血|回吐|高危/.test(text)) return { label: '承压', cls: 'down' };
    if (/利多|受益|走强|多头|支撑|修复|偏暖|占优|避险|弹性/.test(text)) return { label: '利多', cls: 'up' };
    if (/分化|先抑|观望|上半场/.test(text)) return { label: '分化', cls: 'warn' };
    return { label: '中性', cls: 'flat' };
  }

  function analyzeNewsItem(item, thermo) {
    const text = `${item.title || ''} ${item.summary || ''}`;
    const d = thermo.derived;
    let matched = NEWS_RULES.find((r) => r.keywords.test(text));
    const isSpecificMacro = Boolean(matched);
    if (!matched) {
      matched = {
        id: 'macro_general',
        tag: '全球综合财经',
        hawkish: /\b(fall|drop|risk|warn|fear|decline|crisis|loss)\b|下跌|风险|警告|承压|危机/i,
        dovish: /\b(rise|gain|growth|rally|recover|strong)\b|上涨|增长|复苏|走强/i,
        stage1: (tone) => tone === 'hawkish' ? '市场风险偏好边际转谨慎，短期波动率存在抬升可能。' : '整体市场情绪偏稳，维持多资产均衡观察。',
        impacts: (tone) => tone === 'hawkish'
          ? { us_equity: '短线观望', cn_hk_equity: '短线观望', gold: '中性偏稳', bonds_cash: '防御属性强化' }
          : { us_equity: '温和偏暖', cn_hk_equity: '温和偏暖', gold: '中性', bonds_cash: '基准持有' },
        ruleLink: () => '无单一极端宏观触发，按当前双层温度计与永久组合再平衡纪律稳步执行即可。'
      };
    }

    let tone = 'neutral';
    if (matched.hawkish && matched.hawkish.test(text)) tone = 'hawkish';
    else if (matched.dovish && matched.dovish.test(text)) tone = 'dovish';

    const highSignal = item.source_tier === 1 || /fomc|powell|federal reserve|ecb|imf|cpi|pce|nonfarm|payroll|treasury|yield|政治局|央行|美联储|降息|加息|关税|美债|非农|通胀/i.test(text);
    const importance = highSignal ? '高' : '中';

    // Macro relevance score for smart sorting (puts true policy/macro movers on top, hides corporate noise by default)
    let relevanceScore = isSpecificMacro ? 65 : 25;
    if (item.source_tier === 1) relevanceScore += 25;
    if (highSignal) relevanceScore += 15;
    if (tone !== 'neutral') relevanceScore += 8;
    // Penalize single-company minor deals/intraday individual stock noise
    if (/收购.*股权|调研.*次|人事|高管|财报季预告|股份下跌|股份上涨|科技下跌|板块走弱|涨超\d+%|跌超\d+%/i.test(text) && !highSignal) relevanceScore -= 30;

    const impacts = matched.impacts(tone);
    const stage1 = matched.stage1(tone);
    const shortImpacts = {
      us: compactDir(impacts.us_equity),
      cn: compactDir(impacts.cn_hk_equity),
      gold: compactDir(impacts.gold),
      bond: compactDir(impacts.bonds_cash)
    };

    const isEnglish = item.lang === 'en' || !/[\u4e00-\u9fa5]/.test(item.title || '');
    const zhSummaryLine = isEnglish
      ? `${matched.tag}（${tone === 'hawkish' ? '偏紧警示' : tone === 'dovish' ? '偏松利多' : '政策动态'}）：${stage1}`
      : '';

    return {
      ...item,
      category: matched.tag,
      categoryId: matched.id,
      tone,
      toneLabel: tone === 'hawkish' ? '偏紧 / 警示' : (tone === 'dovish' ? '偏松 / 利多' : '中性观察'),
      importance,
      relevanceScore: clamp(relevanceScore, 0, 100),
      isCoreMacro: relevanceScore >= 60,
      isEnglish,
      zhSummaryLine,
      shortImpacts,
      breakdown: {
        stage1,
        impacts,
        ruleLink: matched.ruleLink(tone, d)
      }
    };
  }

  /**
   * 5. 纯客观规则化稳健周期配置与风控红线引擎（无个人持仓输入）
   */
  function computeStrategy(data, thermo, chains) {
    const d = thermo.derived;
    const byId = {};
    thermo.assets.forEach((a) => { byId[a.id] = a; });

    // Dynamic allocation intervals anchored to Permanent Portfolio philosophy
    // US Equity: baseline 20-25%
    const usT = byId.us_equity.temp;
    const cnT = byId.cn_hk_equity.temp;
    const gdT = byId.gold.temp;

    const usMid = clamp(Math.round(32 - (usT - 20) * 0.28), 10, 34);
    const cnMid = clamp(Math.round(28 - (cnT - 20) * 0.25), 8, 30);
    let goldMid = clamp(Math.round(28 - (gdT - 35) * 0.16), 15, 30);
    if (d.goldCrisisStage === 'stage1_crunch') goldMid = Math.min(goldMid, 20);
    if (d.goldCrisisStage === 'stage2_decouple') goldMid = Math.max(goldMid, 25);

    // Ensure bonds + cash defense stays >= 25% (respecting 30% cash buffer discipline in warm/hot regimes)
    const equityPlusGold = usMid + cnMid + goldMid;
    let defenseMid = 100 - equityPlusGold;
    if (defenseMid < 25) {
      const trim = 25 - defenseMid;
      defenseMid = 25;
      // trim proportionally from hottest risk bucket
      if (usT >= cnT) {
        // adjust display below
      }
    }
    const finalUs = clamp(usMid - (equityPlusGold > 75 ? Math.round((equityPlusGold - 75) * 0.6) : 0), 10, 32);
    const finalCn = clamp(cnMid - (equityPlusGold > 75 ? Math.round((equityPlusGold - 75) * 0.4) : 0), 8, 28);
    const finalGold = goldMid;
    const finalDefense = Math.max(20, 100 - finalUs - finalCn - finalGold);

    // Split defense between short-term cash/T-bills (SGOV/货基) and medium/long Treasuries
    const longBondShare = d.us10y >= 4.4 ? Math.round(finalDefense * 0.42) : Math.round(finalDefense * 0.28);
    const cashShortShare = Math.max(12, finalDefense - longBondShare);

    const spxVal = num(data.indicators && data.indicators.spx, 5900);
    const spx52High = num(data.indicators && data.indicators.spx_52w_high, spxVal / (1 + d.spxDrawdown / 100));
    const ndxVal = num(data.indicators && data.indicators.ndx, 21000);
    const ndx52High = num(data.indicators && data.indicators.ndx_52w_high, ndxVal / (1 + d.ndxDrawdown / 100));

    const allocations = [
      {
        id: 'us_equity',
        name: '美股宽基核心（SPX / VOO 为主）',
        range: `${Math.max(8, finalUs - 3)}% – ${Math.min(35, finalUs + 3)}%`,
        mid: finalUs,
        temp: usT,
        color: '#60A5FA',
        rhythm: usT >= 65
          ? `偏热谨慎：暂停一次性追高，保留弹药；左侧金字塔首档触发参考位：标普 500 回撤 -6.5%（约 ${Math.round(spx52High * 0.935)} 点）、纳指 100 回撤 -9%（约 ${Math.round(ndx52High * 0.91)} 点）。`
          : (usT <= 40
            ? `性价比凸显：按 1-1-1.5-1.5-2-2-3 金字塔序列分批建仓宽基指数，单笔不超总资金 5%。`
            : `中性均衡：维持定投节奏，优先标普 500 宽基分散单一科技集中度。`)
      },
      {
        id: 'cn_hk_equity',
        name: 'A股与港股（红利低波 + 沪深300/恒生宽基）',
        range: `${Math.max(5, finalCn - 3)}% – ${Math.min(32, finalCn + 3)}%`,
        mid: finalCn,
        temp: cnT,
        color: '#34D399',
        rhythm: d.aShareTurnover < 1.5
          ? `缩量防守期（成交 < 1.5 万亿）：以央国企高股息红利 + 沪深300 宽基为主，严避无净现金流的小微盘题材。`
          : (cnT <= 42
            ? `股债利差 ERP 处优势区（+${d.csi300Erp.toFixed(2)}%）：适合分批定投宽基与港股高息，右侧加速等待“跌停 <10 家 + 3 日不新低”。`
            : `维持基准配置，按 35%/15% 永久组合纪律执行机械再平衡。`)
      },
      {
        id: 'gold',
        name: '黄金贵金属（现货/黄金 ETF 底仓）',
        range: `${Math.max(12, finalGold - 3)}% – ${Math.min(32, finalGold + 3)}%`,
        mid: finalGold,
        temp: gdT,
        color: '#D4AF37',
        rhythm: d.goldCrisisStage === 'stage1_crunch'
          ? `处于危机上半场（股金同跌）：暂停加仓，守住现金，等待“股市续跌而黄金企稳”的分家信号。`
          : (gdT >= 72
            ? `战略底仓不动摇（美债信用对冲未证伪），但短期相对 AISC 偏热，仅借回踩分批补仓、忌高位梭哈。`
            : `具备良好主权信用与通胀对冲价值，维持永久组合核心底仓并随再平衡微调。`)
      },
      {
        id: 'bonds_cash',
        name: `美债与防御现金（短债/货基约 ${cashShortShare}% + 中长债约 ${longBondShare}%）`,
        range: `${Math.max(20, finalDefense - 3)}% – ${Math.min(60, finalDefense + 3)}%`,
        mid: finalDefense,
        temp: byId.bonds_cash.temp,
        color: '#94A3B8',
        rhythm: d.us10y >= 4.4
          ? `无风险票息极具吸引力（10Y ${d.us10y.toFixed(2)}%）：SGOV/短债吃确定性高息作为 30% 现金弹药池，辅以阶梯中长债对冲衰退。`
          : `以高流动性短债/货币基金为主守住安全垫，确保大跌窗口具备充足分批加仓弹药。`
      }
    ];

    // 7 Hard Objective Risk Red-Lines
    const redLines = [
      {
        id: 'rl_us10y',
        name: '10Y 美债 4.7% 基差失稳红线',
        current: `${d.us10y.toFixed(2)}%`,
        threshold: '≥ 4.70%',
        triggered: d.us10y >= 4.7,
        warning: d.us10y >= 4.45 && d.us10y < 4.7,
        desc: '突破 4.7% 易引发高杠杆美债基差套利基金去杠杆与风险资产同步抛售。'
      },
      {
        id: 'rl_us30y',
        name: '30Y 美债 5.0% 估值杀伤红线',
        current: `${d.us30y.toFixed(2)}%`,
        threshold: '≥ 5.00%',
        triggered: d.us30y >= 5.0,
        warning: d.us30y >= 4.75 && d.us30y < 5.0,
        desc: '30Y 美债站上 5.0% 历史上多次触发美股显著估值回调。'
      },
      {
        id: 'rl_vix_hike',
        name: '加息周期恐慌抄底禁区',
        current: `VIX ${d.vix.toFixed(1)} · ${d.fedCycle === 'hike' ? '加息期' : d.fedCycle === 'cut' ? '降息期' : '维持期'}`,
        threshold: '加息期且 VIX ≥ 25',
        triggered: d.fedCycle === 'hike' && d.vix >= 25,
        warning: d.fedCycle === 'hike' && d.vix >= 20,
        desc: '加息紧缩周期中恐慌抄底 3 个月平均回报仅 +0.37%，严禁逆货币周期满仓抄底。'
      },
      {
        id: 'rl_a_turnover',
        name: 'A 股 1.5 万亿成交额流动性分水岭',
        current: `${d.aShareTurnover.toFixed(2)} 万亿`,
        threshold: '< 1.50 万亿',
        triggered: d.aShareTurnover < 1.5,
        warning: d.aShareTurnover >= 1.5 && d.aShareTurnover < 1.65,
        desc: '成交跌破 1.5 万亿后小微盘流动性溢价骤降，应切换至红利与大盘宽基防守。'
      },
      {
        id: 'rl_gold_stage1',
        name: '黄金危机上半场（股金同跌）挤兑警报',
        current: d.goldCrisisLabel,
        threshold: '标普与黄金同步急跌',
        triggered: d.goldCrisisStage === 'stage1_crunch',
        warning: false,
        desc: '流动性危机初期机构卖黄金补保证金，切忌第一时间接飞刀，须等股金分家。'
      },
      {
        id: 'rl_dow_div',
        name: '道氏工业/运输指数顶背离预警',
        current: `背离度 ${d.dowDivergence.toFixed(1)}%`,
        threshold: '≥ 8.0%',
        triggered: d.dowDivergence >= 8.0,
        warning: d.dowDivergence >= 4.5 && d.dowDivergence < 8.0,
        desc: '道指工业创新高而运输物流指数滞后超过 8%，暗示实体需求与账面指数脱节。'
      },
      {
        id: 'rl_yen_carry',
        name: '日元套息急升平仓警报',
        current: `20日变幅 ${d.usdjpyChg20d >= 0 ? '+' : ''}${d.usdjpyChg20d.toFixed(1)}%`,
        threshold: '≤ -3.5%',
        triggered: d.usdjpyChg20d <= -3.5,
        warning: d.usdjpyChg20d <= -2.0 && d.usdjpyChg20d > -3.5,
        desc: 'USD/JPY 短线急跌意味着套息交易平仓，警惕全球科技与高 Beta 资产抽血。'
      }
    ];

    const triggeredCount = redLines.filter((r) => r.triggered).length;
    const activeAlerts = chains.filter((c) => c.liveStatus === 'alert').length;

    let overallStance = '稳健均衡 · 严守纪律再平衡';
    if (thermo.globalTemp >= 72 || triggeredCount >= 2) {
      overallStance = '防御优先 · 控仓留现金、严防利率与估值回撤';
    } else if (thermo.globalTemp <= 36 && triggeredCount === 0) {
      overallStance = '积极布局 · 估值安全边际充足、分批金字塔建仓';
    } else if (triggeredCount === 1 || activeAlerts >= 1) {
      overallStance = '谨慎均衡 · 存在局部红线警报、结构防守为主';
    }

    return {
      overallStance,
      triggeredCount,
      allocations,
      redLines,
      pyramidGuide: [
        { target: '标普 500 宽基', trigger: `距 52 周高点回撤 ≥ 6.5%（参考 ~${Math.round(spx52High * 0.935)}）`, step: '每再跌 2.5%–3.0% 递增一档（6 档以上）' },
        { target: '纳斯达克 100', trigger: `距 52 周高点回撤 ≥ 9.0%（参考 ~${Math.round(ndx52High * 0.91)}）`, step: '每再跌 3.5% 递增一档（7 档以上）' },
        { target: 'A/港股核心宽基', trigger: '沪深300 ERP 处近 5 年高分位 + 跌停 < 10 家', step: '右侧确认“缩量+连续 3 日不新低”后加快定投' }
      ],
      disclaimer: '免责声明：本看板所有温度读数、传导分析与配置区间均由公开可查证市场数据及透明数学规则自动生成，仅供宏观研究与纪律参考，不构成任何个性化持牌证券投资建议或收益承诺。市场存在极端尾部风险，投资决策请结合自身流动性需求与风险承受能力独立判断。'
    };
  }

  /**
   * 一句话看懂当下（由系统自动综合温度、红线与跨资产分化，不把拼图留给用户）
   */
  function buildPlainOverviewSummary(thermo, strategy) {
    const d = thermo.derived;
    const byId = {};
    thermo.assets.forEach((a) => { byId[a.id] = a; });

    const hotNames = thermo.assets.filter((a) => a.id !== 'bonds_cash' && a.temp >= 65).map((a) => a.name);
    const coolNames = thermo.assets.filter((a) => a.temp <= 40).map((a) => (a.id === 'bonds_cash' ? '美债/短债' : a.name));

    const parts = [];
    if (d.us10y >= 4.7 || d.us30y >= 5.0) {
      parts.push(`美债长端利率突破警戒（10Y ${d.us10y.toFixed(2)}% / 30Y ${d.us30y.toFixed(2)}%）`);
    } else if (d.vix >= 25) {
      parts.push(`市场恐慌升温（VIX ${d.vix.toFixed(1)}）`);
    } else {
      parts.push(`全局宏观风险温度 ${thermo.globalTemp}°（${thermo.globalZone.label}）`);
    }

    if (hotNames.length > 0 && coolNames.length > 0) {
      parts.push(`${hotNames.join('、')}偏热忌追高，而${coolNames.join('、')}具高性价比`);
    } else if (hotNames.length > 0) {
      parts.push(`${hotNames.join('、')}整体偏热，宜控仓留足 30% 现金垫`);
    } else if (coolNames.length > 0) {
      parts.push(`${coolNames.join('、')}处于偏冷区间，可按金字塔节奏分批配置`);
    }

    return `${parts.join('，')}。`;
  }

  /**
   * 让每条公开数据自己说明自己：输出 4–10 字白话状态标签 + 是否异动/核心锚
   */
  function getIndicatorVerdict(key, ind, thermo) {
    const v = typeof ind.value === 'number' ? ind.value : parseFloat(ind.value);
    const d = thermo.derived;
    if (!Number.isFinite(v)) return { text: '参考观测', level: 'flat', isAlert: false, isCore: false };

    switch (key) {
      case 'us10y':
        return v >= 4.7
          ? { text: '已破4.7%警戒线', level: 'alert', isAlert: true, isCore: true }
          : (v >= 4.4 ? { text: '逼近4.7%警戒', level: 'watch', isAlert: false, isCore: true } : { text: '处于温和区间', level: 'calm', isAlert: false, isCore: true });
      case 'us30y':
        return v >= 5.0
          ? { text: '破5.0%估值杀伤线', level: 'alert', isAlert: true, isCore: true }
          : (v >= 4.7 ? { text: '逼近5.0%警戒', level: 'watch', isAlert: false, isCore: true } : { text: '长端压力可控', level: 'calm', isAlert: false, isCore: true });
      case 't10y2y':
        return v < 0
          ? { text: '曲线倒挂·紧缩预警', level: 'alert', isAlert: true, isCore: true }
          : (v <= 0.35 ? { text: '刚解除倒挂·防衰退滞后', level: 'watch', isAlert: false, isCore: true } : { text: '正常正斜率', level: 'calm', isAlert: false, isCore: true });
      case 'tips10y':
        return v >= 2.2
          ? { text: '实际利率极高·债息丰厚', level: 'calm', isAlert: false, isCore: true }
          : { text: '实际利率适中', level: 'flat', isAlert: false, isCore: true };
      case 'debt_to_gdp':
        return v >= 120
          ? { text: '超120%·主权信用承压', level: 'watch', isAlert: true, isCore: true }
          : { text: '债务水平可控', level: 'calm', isAlert: false, isCore: false };
      case 'net_interest_to_gdp':
        return v >= 3.5
          ? { text: '利息挤压财政空间', level: 'alert', isAlert: true, isCore: true }
          : { text: '利息负担尚可', level: 'flat', isAlert: false, isCore: false };
      case 'spx':
        return d.spxDrawdown <= -6.5
          ? { text: `回撤${Math.abs(d.spxDrawdown).toFixed(1)}%·触及左侧首档`, level: 'watch', isAlert: true, isCore: true }
          : { text: `距高点${d.spxDrawdown.toFixed(1)}%·未触买点`, level: 'flat', isAlert: false, isCore: true };
      case 'ndx':
        return d.ndxDrawdown <= -9.0
          ? { text: `回撤${Math.abs(d.ndxDrawdown).toFixed(1)}%·触发-9%分批观察`, level: 'watch', isAlert: true, isCore: true }
          : { text: `距高点${d.ndxDrawdown.toFixed(1)}%`, level: 'flat', isAlert: false, isCore: true };
      case 'spx_pe':
        return v >= 24
          ? { text: `估值偏贵 · ERP ${d.spxErp >= 0 ? '+' : ''}${d.spxErp.toFixed(2)}%`, level: 'alert', isAlert: true, isCore: true }
          : (v <= 18 ? { text: '进入历史强反弹估值区', level: 'calm', isAlert: false, isCore: true } : { text: '估值中性区间', level: 'flat', isAlert: false, isCore: true });
      case 'csi300':
        return { text: `股债利差 +${d.csi300Erp.toFixed(2)}% · 股票偏便宜`, level: 'calm', isAlert: false, isCore: true };
      case 'hsi':
        return (ind.pct_5y || 50) <= 40
          ? { text: '5年低分位 · 估值具安全垫', level: 'calm', isAlert: false, isCore: true }
          : { text: '估值中性观察', level: 'flat', isAlert: false, isCore: true };
      case 'a_share_turnover_trillion':
        return v < 1.5
          ? { text: '低于1.5万亿·存量防守', level: 'alert', isAlert: true, isCore: true }
          : (v > 2.4 ? { text: '放量过热·防短期拥挤', level: 'watch', isAlert: true, isCore: true } : { text: '1.5万亿上方·流动性健康', level: 'calm', isAlert: false, isCore: true });
      case 'a_share_limit_down':
        return v >= 30
          ? { text: '跌停超30家·恐慌期规避', level: 'alert', isAlert: true, isCore: true }
          : (v < 10 ? { text: '跌停<10家·恐慌已出清', level: 'calm', isAlert: false, isCore: true } : { text: '局部抛压消化中', level: 'watch', isAlert: false, isCore: true });
      case 'dxy':
        return v >= 106
          ? { text: '强美元·压制全球流动性', level: 'watch', isAlert: true, isCore: true }
          : { text: '美元温和', level: 'calm', isAlert: false, isCore: true };
      case 'usdjpy':
        return d.usdjpyChg20d <= -3.5
          ? { text: '日元急升·套息平仓警报', level: 'alert', isAlert: true, isCore: true }
          : (v >= 158 ? { text: '高位防日银干预波动', level: 'watch', isAlert: false, isCore: true } : { text: '汇率平稳', level: 'flat', isAlert: false, isCore: true });
      case 'vix':
        return v >= 25
          ? { text: d.fedCycle === 'hike' ? '加息期恐慌·忌接飞刀' : '恐慌高点·留意左侧', level: 'alert', isAlert: true, isCore: true }
          : (v < 14 ? { text: '极度自满·防突发回撤', level: 'watch', isAlert: false, isCore: true } : { text: '波动温和正常', level: 'calm', isAlert: false, isCore: true });
      case 'rsp_vs_spy_60d':
        return v <= -3
          ? { text: '宽度变窄·少数巨头独撑', level: 'watch', isAlert: true, isCore: true }
          : { text: '等权跑赢·市场宽度健康', level: 'calm', isAlert: false, isCore: true };
      case 'dow_divergence_pct':
        return v >= 8
          ? { text: '运输滞后>8%·顶背离预警', level: 'alert', isAlert: true, isCore: true }
          : { text: '工业运输同步·无背离', level: 'calm', isAlert: false, isCore: false };
      case 'gold':
        return { text: `矿企成本底 ${d.goldToAisc.toFixed(2)}倍 · ${d.goldToAisc >= 1.9 ? '偏热勿追' : '合理底仓'}`, level: d.goldToAisc >= 1.9 ? 'watch' : 'calm', isAlert: false, isCore: true };
      case 'gvz':
        return v >= 24
          ? { text: '黄金波动偏高·忌一次性追高', level: 'watch', isAlert: true, isCore: true }
          : { text: '黄金波动平稳', level: 'flat', isAlert: false, isCore: false };
      case 'btc':
        return (ind.dd_52w || 0) <= -25
          ? { text: '外圈流动性显著失血', level: 'watch', isAlert: true, isCore: true }
          : { text: '外圈流动性先行正常', level: 'flat', isAlert: false, isCore: true };
      default:
        return { text: ind.threshold || '公开基准观测', level: 'flat', isAlert: false, isCore: false };
    }
  }

  global.MacroEngines = {
    getZone,
    evaluateInstitutionalCalendar,
    computeThermometers,
    evaluateCausalChains,
    analyzeNewsItem,
    computeStrategy,
    buildPlainOverviewSummary,
    getIndicatorVerdict
  };
})(window);
