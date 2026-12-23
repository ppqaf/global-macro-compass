/**
 * 全球宏观周期罗盘 · 前端交互与渲染控制器
 * 遵循八大体验原则：系统先判断、隐藏此刻无用项、后台自动做、处处一致、
 * 按下有回应再按能收回、不打断阅读、防误碰保护、界面自解释。
 */
(function () {
  'use strict';

  const CHEVRON_SVG = `<span class="chevron" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg></span>`;

  const state = {
    activeTab: 'overview',
    tabScrollPos: {},
    dataFilter: 'focus', // Default: smart alerts + core macro anchors
    newsFilter: 'core',  // Default: high-relevance macro/policy only
    simChainId: null,
    openChainIds: new Set(),
    chainsInitialized: false,
    openNewsKeys: new Set(),
    expandedAssetId: null,
    expandedDimId: null,
    market: null,
    news: null,
    thermo: null,
    chains: null,
    analyzedNews: [],
    strategy: null,
    aiCache: {},
    clearConfirmTimer: null,
    actionsCooldownUntil: 0
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtTimeShort(iso) {
    if (!iso) return '--';
    try {
      const d = new Date(iso);
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mi = String(d.getMinutes()).padStart(2, '0');
      return `${mm}-${dd} ${hh}:${mi}`;
    } catch {
      return String(iso).slice(0, 16);
    }
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function hasAiKey() {
    const s = window.LiveFetcher.loadSettings();
    return Boolean((s.aiApiKey || '').trim());
  }

  function hasAnySecrets() {
    const s = window.LiveFetcher.loadSettings();
    return Boolean((s.aiApiKey || '').trim() || (s.githubToken || '').trim());
  }

  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  function themeZoneColor(zoneKey, fallback) {
    const isLight = currentTheme() === 'light';
    const map = isLight
      ? { freeze: '#0284C7', cool: '#0D9488', neutral: '#059669', warm: '#D97706', hot: '#DC2626' }
      : { freeze: '#38BDF8', cool: '#2DD4BF', neutral: '#10B981', warm: '#F59E0B', hot: '#EF4444' };
    return map[zoneKey] || fallback;
  }

  function themeZonePillStyle(zoneKey) {
    const isLight = currentTheme() === 'light';
    const styles = isLight
      ? {
          freeze: 'background:#E0F2FE;color:#0369A1;',
          cool: 'background:#CCFBF1;color:#0F766E;',
          neutral: 'background:#DCFCE7;color:#047857;',
          warm: 'background:#FEF3C7;color:#B45309;',
          hot: 'background:#FEE2E2;color:#B91C1C;'
        }
      : {
          freeze: 'background:rgba(56,189,248,0.16);color:#7DD3FC;',
          cool: 'background:rgba(45,212,191,0.16);color:#5EEAD4;',
          neutral: 'background:rgba(16,185,129,0.16);color:#6EE7B7;',
          warm: 'background:rgba(245,158,11,0.16);color:#FCD34D;',
          hot: 'background:rgba(239,68,68,0.18);color:#FCA5A5;'
        };
    return styles[zoneKey] || styles.neutral;
  }

  function renderSparkline(values, color) {
    if (!Array.isArray(values) || values.length < 3) return '';
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const w = 72;
    const h = 22;
    const pts = values.map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - 2 - ((v - min) / span) * (h - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    return `<svg class="sparkline-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" points="${pts}"/></svg>`;
  }

  /**
   * 渲染无遮挡弧形温度计 SVG（指标圆环位于弧线上，中央大字读数完全独立清爽）
   */
  function renderGlobalGaugeSvg(temp, zone) {
    const clamped = Math.max(0, Math.min(100, temp));
    const angleDeg = -180 + (clamped / 100) * 180;
    const rad = (angleDeg * Math.PI) / 180;
    const cx = 160;
    const cy = 152;
    const r = 108;

    const zColor = themeZoneColor(zone.key, zone.color);
    const isLight = currentTheme() === 'light';
    const trackBg = isLight ? '#E6DFCE' : '#2A3240';
    const tickFill = isLight ? '#6B7280' : '#7B879B';
    const scoreFill = isLight ? '#111827' : '#F3F5F8';
    const subFill = isLight ? '#6B7280' : '#8B96A8';
    const dividerStroke = isLight ? '#F6F4EE' : '#121822';
    const pointerStroke = isLight ? '#111827' : '#F3F5F8';
    const dotInner = '#FFFFFF';
    const dotCore = isLight ? '#111827' : '#0B0E14';

    function polar(pct, radius) {
      const a = ((-180 + pct * 1.8) * Math.PI) / 180;
      return [cx + radius * Math.cos(a), cy + radius * Math.sin(a)];
    }

    function arcPath(startPct, endPct) {
      const [x1, y1] = polar(startPct, r);
      const [x2, y2] = polar(endPct, r);
      return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    }

    const tx = cx + r * Math.cos(rad);
    const ty = cy + r * Math.sin(rad);
    const p1x = cx + (r - 9) * Math.cos(rad);
    const p1y = cy + (r - 9) * Math.sin(rad);
    const p2x = cx + (r - 19) * Math.cos(rad);
    const p2y = cy + (r - 19) * Math.sin(rad);

    const [d25x1, d25y1] = polar(25, r - 8);
    const [d25x2, d25y2] = polar(25, r + 8);
    const [d75x1, d75y1] = polar(75, r - 8);
    const [d75x2, d75y2] = polar(75, r + 8);

    const activeArc = clamped > 0.5
      ? `<path d="${arcPath(0, clamped)}" fill="none" stroke="${zColor}" stroke-width="14" stroke-linecap="round"/>`
      : '';

    return `
      <svg class="gauge-svg" viewBox="0 0 320 176" role="img" aria-label="全球宏观风险温度计 ${temp}度">
        <path d="${arcPath(0, 100)}" fill="none" stroke="${trackBg}" stroke-width="14" stroke-linecap="round"/>
        <path d="${arcPath(0, 20)}" fill="none" stroke="${themeZoneColor('freeze')}" stroke-width="14" stroke-linecap="butt" opacity="0.16"/>
        <path d="${arcPath(20, 40)}" fill="none" stroke="${themeZoneColor('cool')}" stroke-width="14" stroke-linecap="butt" opacity="0.16"/>
        <path d="${arcPath(40, 60)}" fill="none" stroke="${themeZoneColor('neutral')}" stroke-width="14" stroke-linecap="butt" opacity="0.16"/>
        <path d="${arcPath(60, 80)}" fill="none" stroke="${themeZoneColor('warm')}" stroke-width="14" stroke-linecap="butt" opacity="0.16"/>
        <path d="${arcPath(80, 100)}" fill="none" stroke="${themeZoneColor('hot')}" stroke-width="14" stroke-linecap="butt" opacity="0.16"/>
        ${activeArc}
        <line x1="${d25x1.toFixed(1)}" y1="${d25y1.toFixed(1)}" x2="${d25x2.toFixed(1)}" y2="${d25y2.toFixed(1)}" stroke="${dividerStroke}" stroke-width="2"/>
        <line x1="${d75x1.toFixed(1)}" y1="${d75y1.toFixed(1)}" x2="${d75x2.toFixed(1)}" y2="${d75y2.toFixed(1)}" stroke="${dividerStroke}" stroke-width="2"/>
        <line x1="${cx}" y1="${cy - r - 10}" x2="${cx}" y2="${cy - r + 12}" stroke="${tickFill}" stroke-width="1.2" stroke-dasharray="2.5 2.5" opacity="0.75"/>
        <text x="42" y="156" text-anchor="end" fill="${tickFill}" font-size="11" font-family="SF Mono, monospace">0°</text>
        <text x="72" y="70" text-anchor="end" fill="${tickFill}" font-size="11" font-family="SF Mono, monospace">25°</text>
        <text x="${cx}" y="24" text-anchor="middle" fill="${tickFill}" font-size="11.5" font-weight="600">50°均衡</text>
        <text x="248" y="70" text-anchor="start" fill="${tickFill}" font-size="11" font-family="SF Mono, monospace">75°</text>
        <text x="278" y="156" text-anchor="start" fill="${tickFill}" font-size="11" font-family="SF Mono, monospace">100°</text>
        <line x1="${p1x.toFixed(1)}" y1="${p1y.toFixed(1)}" x2="${p2x.toFixed(1)}" y2="${p2y.toFixed(1)}" stroke="${pointerStroke}" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="9.5" fill="${zColor}"/>
        <circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="5.5" fill="${dotInner}"/>
        <circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="2.4" fill="${dotCore}"/>
        <text x="${cx}" y="130" text-anchor="middle" fill="${scoreFill}" font-size="44" font-weight="800" font-family="SF Mono, ui-monospace, Menlo, monospace" letter-spacing="-1">${temp}°</text>
        <text x="${cx}" y="152" text-anchor="middle" fill="${subFill}" font-size="11.5" font-weight="500">全球宏观风险综合温度</text>
      </svg>
    `;
  }

  function recomputeAll() {
    if (!state.market) return;
    state.thermo = window.MacroEngines.computeThermometers(state.market);
    state.chains = window.MacroEngines.evaluateCausalChains(state.market, state.thermo);
    state.strategy = window.MacroEngines.computeStrategy(state.market, state.thermo, state.chains);

    // System decides: auto-open ONLY triggered alert chains on first load (calm ones stay quiet)
    if (!state.chainsInitialized) {
      state.openChainIds.clear();
      const alerts = state.chains.filter((c) => c.liveStatus === 'alert');
      if (alerts.length > 0) {
        alerts.forEach((c) => state.openChainIds.add(c.id));
      } else if (state.chains[0]) {
        state.openChainIds.add(state.chains[0].id);
      }
      state.chainsInitialized = true;
    }

    const rawItems = (state.news && Array.isArray(state.news.items)) ? state.news.items : [];
    state.analyzedNews = rawItems
      .map((it) => window.MacroEngines.analyzeNewsItem(it, state.thermo))
      .sort((a, b) => {
        // Prioritize macro relevance first, then recency
        if (Math.abs(b.relevanceScore - a.relevanceScore) >= 20) {
          return b.relevanceScore - a.relevanceScore;
        }
        return String(b.published_at || '').localeCompare(String(a.published_at || ''));
      });
  }

  function updateSyncBadge() {
    const txt = document.getElementById('syncText');
    if (!txt || !state.market) return;
    const isLive = state.market.fetch_mode === 'hybrid_live_client';
    const ts = state.market.live_refreshed_at || state.market.updated_at;
    txt.textContent = `${isLive ? '实时' : '快照'} ${fmtTimeShort(ts)}`;
  }

  /* ==================== TAB 1: 双层温度计总览 ==================== */
  function renderOverviewTab() {
    const el = document.getElementById('tab-overview');
    const t = state.thermo;
    const s = state.strategy;
    const activeAlerts = state.chains.filter((c) => c.liveStatus === 'alert');
    const plainTakeaway = window.MacroEngines.buildPlainOverviewSummary(t, s);

    const assetCardsHtml = t.assets.map((a) => {
      const expanded = state.expandedAssetId === a.id;
      const aColor = themeZoneColor(a.zone.key, a.zone.color);
      const metricsHtml = a.keyMetrics.map((km) => `
        <div class="mini-kv">
          <span class="mini-k">${esc(km.label)}</span>
          <span class="mini-v mono">${esc(km.value)}</span>
        </div>
      `).join('');

      // Make bond temperature self-explanatory on the badge
      const badgeLabel = a.id === 'bonds_cash'
        ? `${a.action.label} · 债息${t.derived.us10y.toFixed(2)}%`
        : `${a.action.label} · ${a.zone.short}`;

      return `
        <article class="asset-card ${expanded ? 'expanded' : ''}" data-asset-id="${a.id}" role="button" tabindex="0" aria-expanded="${expanded}">
          <div class="asset-top">
            <div style="min-width:0;">
              <div class="asset-title">${esc(a.name)}</div>
              <div class="asset-sub">${esc(a.subtitle)}</div>
            </div>
            <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
              <div class="asset-temp mono" style="color:${aColor}">${a.temp}°</div>
              ${CHEVRON_SVG}
            </div>
          </div>
          <div class="bar-track" style="margin-top:8px;">
            <div class="bar-fill" style="width:${a.temp}%;background:${aColor}"></div>
          </div>
          <span class="asset-action-pill" style="color:${aColor}">${esc(badgeLabel)}</span>
          <div class="asset-mini-metrics">${metricsHtml}</div>
          ${expanded ? `<div class="asset-note">${esc(a.note)}</div>` : ''}
        </article>
      `;
    }).join('');

    const dimsHtml = t.dimensions.map((d) => {
      const isOpen = state.expandedDimId === d.id;
      const dColor = themeZoneColor(d.zone.key, d.zone.color);
      return `
        <div class="dim-item ${isOpen ? 'is-open' : ''}">
          <div class="dim-header toggle-row" data-dim-id="${d.id}" role="button" tabindex="0" aria-expanded="${isOpen}">
            <div class="dim-name-wrap">
              <span class="dim-name">${esc(d.name)}</span>
              <span class="dim-weight mono">${d.weight}%</span>
            </div>
            <div style="display:flex;align-items:center;gap:4px;">
              <span class="dim-score mono" style="color:${dColor}">${d.score}° · ${esc(d.zone.short)}</span>
              ${CHEVRON_SVG}
            </div>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${d.score}%;background:${dColor}"></div>
          </div>
          <div class="dim-detail">${esc(d.summary)}</div>
          ${isOpen ? `<div class="dim-formula">透明权重公式：${esc(d.formula)}</div>` : ''}
        </div>
      `;
    }).join('');

    const zonePillStyle = themeZonePillStyle(t.globalZone.key);
    const regimeStatusCls = s.triggeredCount >= 2 ? 'status-alert' : (s.triggeredCount === 1 ? 'status-watch' : 'status-calm');
    const regimeShort = s.triggeredCount >= 2 ? '防御优先体制' : (t.globalTemp <= 38 ? '左侧布局体制' : '均衡再平衡体制');

    const zoneShortDesc = {
      freeze: '高安全边际 · 左侧布局区',
      cool: '估值偏冷 · 分批定投区',
      neutral: '多空均衡 · 纪律再平衡区',
      warm: '利率估值偏紧 · 放缓追高区',
      hot: '过热警戒 · 防御降仓区'
    }[t.globalZone.key] || t.globalZone.desc;

    el.innerHTML = `
      <div class="card-hero">
        <div class="hero-top-row">
          <div>
            <div class="hero-kicker">DUAL-LAYER MACRO THERMOMETER</div>
            <h2 class="hero-title">双层全球宏观风险温度计</h2>
          </div>
          <span class="regime-pill ${regimeStatusCls}">${regimeShort}</span>
        </div>

        <div class="gauge-well">
          <div class="gauge-stage">
            ${renderGlobalGaugeSvg(t.globalTemp, t.globalZone)}
          </div>
          <div class="gauge-directions">
            <span class="gauge-dir-left">← 极寒安全（左侧布局）</span>
            <span class="gauge-dir-right">过热高危（防御减仓） →</span>
          </div>
          <span class="gauge-zone-pill" style="${zonePillStyle}">${esc(t.globalZone.label)} · ${esc(zoneShortDesc)}</span>
          <div class="hero-quick-row">
            <button class="quick-jump-btn" data-jump-tab="strategy" type="button">
              风控红线 <strong class="mono" style="color:${s.triggeredCount > 0 ? 'var(--status-alert-fg)' : 'var(--status-calm-fg)'}">${s.triggeredCount}/7</strong> ↗
            </button>
            <button class="quick-jump-btn" data-jump-tab="chains" type="button">
              传导警戒 <strong class="mono" style="color:${activeAlerts.length > 0 ? 'var(--status-alert-fg)' : 'var(--text-primary)'}">${activeAlerts.length}条</strong> ↗
            </button>
          </div>
        </div>

        <div class="stance-banner">
          <strong>一句话看懂当下：</strong>${esc(plainTakeaway)}
        </div>
      </div>

      <div class="section-head">
        <h2 class="section-title">四大资产独立温度</h2>
        <span class="section-sub">轻点展开行动建议，再点收回</span>
      </div>
      <div class="asset-grid">${assetCardsHtml}</div>

      <div class="section-head">
        <h2 class="section-title">五维权重透明拆解</h2>
        <span class="section-sub">轻点查看计算公式</span>
      </div>
      <div class="card">
        <div class="dim-list">${dimsHtml}</div>
      </div>
    `;

    el.querySelectorAll('[data-jump-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-jump-tab')));
    });

    el.querySelectorAll('[data-asset-id]').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.getAttribute('data-asset-id');
        state.expandedAssetId = state.expandedAssetId === id ? null : id;
        renderOverviewTab();
      });
    });

    el.querySelectorAll('[data-dim-id]').forEach((row) => {
      row.addEventListener('click', () => {
        const id = row.getAttribute('data-dim-id');
        state.expandedDimId = state.expandedDimId === id ? null : id;
        renderOverviewTab();
      });
    });
  }

  /* ==================== TAB 2: 公开可查证数据看板 ==================== */
  const DISPLAY_KEYS = [
    'us10y', 'us30y', 'us2y', 't10y2y', 'tips10y', 'fedfunds', 'total_debt', 'debt_to_gdp', 'net_interest_to_gdp', 'tlt', 'sgov',
    'spx', 'ndx', 'spx_pe', 'spx_drawdown_52w', 'ndx_drawdown_52w',
    'csi300', 'csi300_pe', 'csi1000', 'chinext', 'hsi', 'cn10y', 'a_share_turnover_trillion', 'a_share_limit_down',
    'dxy', 'usdjpy', 'usdjpy_chg20d', 'usdcny', 'btc', 'iwm', 'iwm_vs_spy_20d', 'xhb_vs_spy_20d', 'm2v',
    'vix', 'rsp_vs_spy_60d', 'dow_divergence_pct', 'kosdaq_nifty_chg60d', 'hy_oas',
    'gold', 'real_gold', 'silver', 'oil', 'copper', 'gold_oil_ratio', 'gvz', 'gold_spx_corr20d'
  ];

  function renderDataTab() {
    const el = document.getElementById('tab-data');
    const ind = state.market.indicators || {};
    const health = state.market.sources_health || {};

    const enriched = DISPLAY_KEYS
      .filter((k) => ind[k])
      .map((k) => {
        const item = { key: k, ...ind[k] };
        item.verdict = window.MacroEngines.getIndicatorVerdict(k, item, state.thermo);
        return item;
      });

    const alertCount = enriched.filter((x) => x.verdict.isAlert).length;
    const focusItems = enriched
      .filter((x) => x.verdict.isAlert || x.verdict.isCore)
      .sort((a, b) => (b.verdict.isAlert ? 1 : 0) - (a.verdict.isAlert ? 1 : 0));

    const categories = [
      { key: 'focus', label: alertCount > 0 ? `重点与异动 (${alertCount}警戒)` : '核心锚点' },
      { key: 'rates', label: '美债信用' },
      { key: 'equities', label: '美股估值' },
      { key: 'cn_hk', label: 'A股港股' },
      { key: 'liquidity', label: '汇率流动' },
      { key: 'volatility', label: '波动宽度' },
      { key: 'gold', label: '黄金商品' },
      { key: 'all', label: `全部 (${enriched.length})` }
    ];

    const pillsHtml = categories.map((c) => `
      <button class="filter-pill ${state.dataFilter === c.key ? 'active' : ''}" data-data-cat="${c.key}" type="button">${esc(c.label)}</button>
    `).join('');

    const filtered = state.dataFilter === 'focus'
      ? focusItems
      : enriched.filter((it) => {
          if (state.dataFilter === 'all') return true;
          if (state.dataFilter === 'equities') return it.category === 'equities' || it.category === 'valuation';
          return it.category === state.dataFilter;
        });

    const cardsHtml = filtered.map((it) => {
      const valNum = typeof it.value === 'number' ? it.value : parseFloat(it.value);
      const valStr = Number.isFinite(valNum)
        ? (Math.abs(valNum) >= 1000 ? valNum.toLocaleString('en-US', { maximumFractionDigits: 2 }) : valNum.toFixed(2))
        : String(it.value);
      const chg = typeof it.chg_1d === 'number' ? it.chg_1d : null;
      const chgClass = chg === null ? 'chg-flat' : (chg > 0 ? 'chg-up' : (chg < 0 ? 'chg-down' : 'chg-flat'));
      const chgText = chg !== null ? `${chg > 0 ? '+' : ''}${chg.toFixed(2)}% 日变动` : '';
      const sparkColor = chg !== null && chg < 0
        ? (currentTheme() === 'light' ? '#DC2626' : '#F87171')
        : (currentTheme() === 'light' ? '#9A7418' : '#D4AF37');
      const sparkHtml = Array.isArray(it.spark) && it.spark.length > 3 ? renderSparkline(it.spark, sparkColor) : '';
      const vCls = `verdict-${it.verdict.level || 'flat'}`;

      return `
        <article class="ind-card">
          <div class="ind-main">
            <div class="ind-left">
              <div class="ind-label">${esc(it.label)}</div>
              <span class="verdict-tag ${vCls}">${esc(it.verdict.text)}</span>
              <div class="ind-meta-line">
                <span>${esc(it.source)}</span>
                ${it.pct_5y !== undefined ? `<span class="mono">· 5年${Math.round(it.pct_5y)}%分位</span>` : ''}
              </div>
            </div>
            ${sparkHtml}
            <div class="ind-right">
              <div class="ind-val mono">${esc(valStr)} <span style="font-size:11px;color:var(--text-muted)">${esc(it.unit || '')}</span></div>
              ${chgText ? `<div class="ind-chg mono ${chgClass}">${esc(chgText)}</div>` : ''}
            </div>
          </div>
          <div class="ind-footer">
            <span class="mono" style="color:var(--text-muted)">更新日期 ${esc(it.as_of || '--')}</span>
            <a class="verify-link" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">官方查证 ↗</a>
          </div>
        </article>
      `;
    }).join('');

    el.innerHTML = `
      <div class="section-head">
        <h2 class="section-title">全公开可查证数据看板</h2>
        <span class="section-sub mono">当前展示 ${filtered.length} 项</span>
      </div>
      <div class="pill-scroll">${pillsHtml}</div>
      <div class="ind-list">${cardsHtml}</div>
      <details class="subtle-details" style="margin-top:12px;">
        <summary>数据接口健康状态（全部免费官方源）</summary>
        <div style="margin-top:8px;font-size:11.5px;color:var(--text-secondary);">
          美财政部利率曲线：<strong class="mono">${health.treasury_curve_ok ? '在线' : '备用'}</strong> ·
          财政部每日国债：<strong class="mono">${health.treasury_fiscal_ok ? '在线' : '备用'}</strong> ·
          腾讯A/港实时：<strong class="mono">${health.tencent_cn_ok ? '在线' : '备用'}</strong> ·
          全球指数与商品：<strong class="mono">${health.yahoo_loaded || 0}/${health.yahoo_total || 30}</strong>。
          每条卡片右下角均附官方原文直链，可随时一键核验。
        </div>
      </details>
    `;

    el.querySelectorAll('[data-data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.dataFilter = btn.getAttribute('data-data-cat');
        renderDataTab();
      });
    });
  }

  /* ==================== TAB 3: 六大跨资产连锁反应沙盘 ==================== */
  function renderChainsTab() {
    const el = document.getElementById('tab-chains');
    const order = { alert: 0, watch: 1, calm: 2 };
    const chains = [...(state.chains || [])].sort((a, b) => (order[a.liveStatus] ?? 9) - (order[b.liveStatus] ?? 9));

    const simChipsHtml = `
      <button class="sim-chip ${state.simChainId === null ? 'active' : ''}" data-sim-id="ALL" type="button">按紧急度排序 (${chains.length})</button>
      ${chains.map((c) => `
        <button class="sim-chip ${state.simChainId === c.id ? 'active' : ''}" data-sim-id="${c.id}" type="button">${esc(c.title.split('·')[1].trim().slice(0, 9))}</button>
      `).join('')}
    `;

    const visibleChains = state.simChainId ? chains.filter((c) => c.id === state.simChainId) : chains;

    const chainsHtml = visibleChains.map((c) => {
      const statusMap = {
        alert: { cls: 'status-alert', text: '警戒触发' },
        watch: { cls: 'status-watch', text: '演变观察' },
        calm:  { cls: 'status-calm',  text: '常态静默' }
      };
      const st = statusMap[c.liveStatus] || statusMap.calm;
      const isOpen = state.simChainId === c.id || state.openChainIds.has(c.id);
      const activeStage = c.stages[c.activeStageIndex] || c.stages[0];

      const stagesHtml = c.stages.map((stNode, idx) => {
        const isActive = idx === c.activeStageIndex;
        return `
          <div class="stage-node ${isActive ? 'active-stage' : ''}">
            <div class="stage-top">
              <span class="stage-step">${esc(stNode.step)}</span>
              ${isActive ? '<span class="stage-active-tag">● 当前实时所处环节</span>' : ''}
            </div>
            <div class="stage-label">${esc(stNode.label)}</div>
            <div class="stage-detail">${esc(stNode.detail)}</div>
          </div>
        `;
      }).join('');

      const assetNames = { us_equity: '美股', cn_hk_equity: 'A/港股', gold: '黄金', bonds_cash: '美债/现金' };
      const impactsHtml = Object.entries(c.impacts).map(([k, v]) => `
        <div class="impact-cell">
          <div class="impact-head">
            <span class="impact-asset">${assetNames[k]}</span>
            <span class="impact-dir">${esc(v.dir)}</span>
          </div>
          <div class="impact-txt">${esc(v.text)}</div>
        </div>
      `).join('');

      return `
        <article class="chain-card ${isOpen ? 'is-open' : ''}">
          <div class="chain-header toggle-row" data-chain-toggle="${c.id}" role="button" tabindex="0" aria-expanded="${isOpen}">
            <div style="min-width:0;flex:1;">
              <h3 class="chain-title">${esc(c.title)}</h3>
              <div class="chain-reading">${esc(c.liveReading)}</div>
              ${!isOpen ? `<div style="margin-top:5px;font-size:12px;color:var(--text-secondary);">当前所处：<strong>${esc(activeStage.label)}</strong></div>` : ''}
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
              <span class="status-chip ${st.cls}">${st.text}</span>
              ${CHEVRON_SVG}
            </div>
          </div>
          ${isOpen ? `
            <div class="stage-flow">${stagesHtml}</div>
            <div class="impact-grid">${impactsHtml}</div>
            <div class="chain-action-box"><strong>纪律应对：</strong>${esc(c.ruleAction)}</div>
          ` : ''}
        </article>
      `;
    }).join('');

    el.innerHTML = `
      <div class="section-head">
        <h2 class="section-title">跨资产因果连锁反应</h2>
        <span class="section-sub">默认只展开警戒链路，轻点可收放</span>
      </div>
      <div class="sim-bar">${simChipsHtml}</div>
      ${chainsHtml}
    `;

    el.querySelectorAll('[data-sim-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-sim-id');
        state.simChainId = id === 'ALL' ? null : id;
        renderChainsTab();
      });
    });

    el.querySelectorAll('[data-chain-toggle]').forEach((hdr) => {
      hdr.addEventListener('click', () => {
        const id = hdr.getAttribute('data-chain-toggle');
        if (state.simChainId === id) {
          state.simChainId = null;
          state.openChainIds.delete(id);
        } else if (state.openChainIds.has(id)) {
          state.openChainIds.delete(id);
        } else {
          state.openChainIds.add(id);
        }
        renderChainsTab();
      });
    });
  }

  /* ==================== TAB 4: 全球权威财经政策拆解 ==================== */
  function renderNewsTab() {
    const el = document.getElementById('tab-news');
    const items = state.analyzedNews || [];
    const coreCount = items.filter((it) => it.isCoreMacro).length;
    const aiEnabled = hasAiKey();

    const filters = [
      { key: 'core', label: `精选宏观 (${coreCount})` },
      { key: 'fed_policy', label: '美联储/央行' },
      { key: 'treasury_fiscal', label: '美债/财政' },
      { key: 'geo_energy', label: '地缘/大宗' },
      { key: 'china_macro', label: '中国/A港股' },
      { key: 'ai_tech_earnings', label: 'AI与科技' },
      { key: 'all', label: `全部快讯 (${items.length})` }
    ];

    const filtered = items.filter((it) => {
      if (state.newsFilter === 'core') return it.isCoreMacro;
      if (state.newsFilter === 'all') return true;
      return it.categoryId === state.newsFilter;
    });

    const pillsHtml = filters.map((f) => `
      <button class="filter-pill ${state.newsFilter === f.key ? 'active' : ''}" data-news-filter="${f.key}" type="button">${esc(f.label)}</button>
    `).join('');

    const cardsHtml = filtered.map((it, idx) => {
      const cardKey = `${it.published_at || idx}_${(it.title || '').slice(0, 20)}`;
      const isOpen = state.openNewsKeys.has(cardKey);
      const aiText = state.aiCache[cardKey];
      const imp = it.breakdown.impacts;
      const si = it.shortImpacts;

      return `
        <article class="news-card ${isOpen ? 'is-open' : ''}">
          <div class="toggle-row" data-news-toggle="${esc(cardKey)}" role="button" tabindex="0" aria-expanded="${isOpen}">
            <div class="news-meta">
              <span class="tag-cat">${esc(it.category)}</span>
              ${it.importance === '高' ? '<span class="tag-imp-high">重磅</span>' : ''}
              <span class="tag-tone-${it.tone}">${esc(it.toneLabel)}</span>
              <span style="color:var(--text-muted)">· ${esc(it.source)}</span>
              <span class="mono" style="color:var(--text-muted);margin-left:auto;">${fmtTimeShort(it.published_at)}</span>
              ${CHEVRON_SVG}
            </div>
            ${it.zhSummaryLine ? `<div class="news-zh-digest">${esc(it.zhSummaryLine)}</div>` : ''}
            <h3 class="news-title">${esc(it.title)}</h3>
            <div class="news-dir-strip">
              <span class="dir-pill dir-${si.us.cls}">美股${esc(si.us.label)}</span>
              <span class="dir-pill dir-${si.cn.cls}">A/港${esc(si.cn.label)}</span>
              <span class="dir-pill dir-${si.gold.cls}">黄金${esc(si.gold.label)}</span>
              <span class="dir-pill dir-${si.bond.cls}">美债${esc(si.bond.label)}</span>
            </div>
          </div>

          ${isOpen ? `
            <div class="news-expand-body">
              ${it.summary ? `<p class="news-summary">${esc(it.summary)}</p>` : ''}
              <div class="breakdown-box">
                <div class="bd-row"><strong>① 宏观一阶传导：</strong>${esc(it.breakdown.stage1)}</div>
                <div class="bd-row">
                  <strong>② 跨资产细化：</strong>
                  美股 [${esc(imp.us_equity)}] · A/港股 [${esc(imp.cn_hk_equity)}] · 黄金 [${esc(imp.gold)}] · 美债现金 [${esc(imp.bonds_cash)}]
                </div>
                <div class="bd-row"><strong>③ 规则库联动：</strong>${esc(it.breakdown.ruleLink)}</div>
              </div>
              <div class="news-actions">
                <a class="verify-link" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">查阅原始报道 ↗</a>
                ${aiEnabled ? `<button class="btn-ai-mini" data-ai-idx="${idx}" data-ai-key="${esc(cardKey)}" type="button">${aiText ? '重新 AI 拆解' : 'AI 深度拆解'}</button>` : ''}
              </div>
              ${aiText ? `<div class="ai-output-box">${esc(aiText)}</div>` : ''}
            </div>
          ` : ''}
        </article>
      `;
    }).join('');

    el.innerHTML = `
      <div class="section-head">
        <h2 class="section-title">全球权威政策与事件拆解</h2>
        <span class="section-sub">轻点卡片展开四级传导，再点收回</span>
      </div>
      <div class="pill-scroll">${pillsHtml}</div>
      ${cardsHtml || '<div class="card">当前分类暂无重磅快讯，可切换到“全部快讯”或点击右上角“刷新”。</div>'}
    `;

    el.querySelectorAll('[data-news-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.newsFilter = btn.getAttribute('data-news-filter');
        renderNewsTab();
      });
    });

    el.querySelectorAll('[data-news-toggle]').forEach((row) => {
      row.addEventListener('click', () => {
        const key = row.getAttribute('data-news-toggle');
        if (state.openNewsKeys.has(key)) state.openNewsKeys.delete(key);
        else state.openNewsKeys.add(key);
        renderNewsTab();
      });
    });

    el.querySelectorAll('[data-ai-idx]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.getAttribute('data-ai-idx'), 10);
        const key = btn.getAttribute('data-ai-key');
        const targetItem = filtered[idx];
        if (!targetItem) return;
        btn.disabled = true;
        btn.textContent = 'AI 推演中...';
        try {
          const reply = await window.LiveFetcher.runAiEventAnalysis(targetItem, state.thermo);
          state.aiCache[key] = reply;
          renderNewsTab();
        } catch (err) {
          showToast(err.message);
          btn.disabled = false;
          btn.textContent = 'AI 深度拆解';
        }
      });
    });
  }

  /* ==================== TAB 5: 纯客观规则化策略与风控红线 ==================== */
  function renderStrategyTab() {
    const el = document.getElementById('tab-strategy');
    const s = state.strategy;
    const cal = state.thermo.calendar;

    const allocBarHtml = s.allocations.map((a) => `
      <div class="alloc-seg" style="width:${a.mid}%;background:${a.color}" title="${esc(a.name)} ${a.mid}%"></div>
    `).join('');

    const allocListHtml = s.allocations.map((a) => `
      <div class="alloc-item">
        <div class="alloc-top">
          <div class="alloc-name">
            <span class="alloc-dot" style="background:${a.color}"></span>
            <span>${esc(a.name)}</span>
          </div>
          <span class="alloc-range mono">${esc(a.range)}</span>
        </div>
        <div class="alloc-rhythm">${esc(a.rhythm)}</div>
      </div>
    `).join('');

    const pyramidHtml = s.pyramidGuide.map((p) => `
      <div class="alloc-item">
        <div class="alloc-top">
          <span style="font-size:13px;font-weight:700;">${esc(p.target)}</span>
          <span class="mono" style="font-size:11.5px;color:var(--c-freeze);">${esc(p.trigger)}</span>
        </div>
        <div class="alloc-rhythm">${esc(p.step)}</div>
      </div>
    `).join('');

    function renderRedlineItem(rl) {
      const badgeCls = rl.triggered ? 'status-alert' : (rl.warning ? 'status-watch' : 'status-calm');
      const badgeTxt = rl.triggered ? '已触发' : (rl.warning ? '逼近警戒' : '安全');
      return `
        <div class="redline-row">
          <div>
            <div class="rl-title">${esc(rl.name)}</div>
            <div class="rl-desc">${esc(rl.desc)}</div>
          </div>
          <div class="rl-right">
            <span class="status-chip ${badgeCls}">${badgeTxt}</span>
            <div class="rl-val mono" style="margin-top:4px;color:var(--text-secondary)">${esc(rl.current)}</div>
            <div style="font-size:10.5px;color:var(--text-muted)">红线 ${esc(rl.threshold)}</div>
          </div>
        </div>
      `;
    }

    const activeRedlines = s.redLines.filter((r) => r.triggered || r.warning);
    const safeRedlines = s.redLines.filter((r) => !r.triggered && !r.warning);

    const calHtml = cal.events.map((ev) => {
      const cls = ev.severity === 'danger' ? 'status-alert' : (ev.severity === 'warn' ? 'status-watch' : 'status-calm');
      return `
        <div class="cal-item">
          <div class="alloc-top">
            <span style="font-size:13px;font-weight:700;">[${esc(ev.region)}] ${esc(ev.title)}</span>
            <span class="status-chip ${cls}">${esc(ev.impact)}</span>
          </div>
          <div style="font-size:11px;color:var(--gold);margin-top:2px;">窗口期：${esc(ev.window)}</div>
          <div class="alloc-rhythm">${esc(ev.detail)}</div>
        </div>
      `;
    }).join('');

    el.innerHTML = `
      <div class="section-head">
        <h2 class="section-title">稳健周期配置参考区间</h2>
        <span class="section-sub">四类合计 100% · 自动配比</span>
      </div>
      <div class="card">
        <div style="font-size:13px;font-weight:700;color:var(--text-primary);">${esc(s.overallStance)}</div>
        <div class="alloc-bar">${allocBarHtml}</div>
        ${allocListHtml}
      </div>

      <div class="section-head">
        <h2 class="section-title">硬风控红线实时核查</h2>
        <span class="section-sub mono">触发 ${s.triggeredCount}/7</span>
      </div>
      <div class="card">
        ${activeRedlines.length > 0
          ? activeRedlines.map(renderRedlineItem).join('')
          : '<div style="font-size:12.5px;color:var(--status-calm-fg);font-weight:600;padding:4px 0;">当前 7 项硬风控红线均处于安全区间，无异常警报。</div>'
        }
        ${safeRedlines.length > 0 ? `
          <details class="subtle-details" style="margin-top:10px;">
            <summary>其余 ${safeRedlines.length} 项安全红线（当前未触发，轻点查看）</summary>
            <div style="margin-top:6px;">${safeRedlines.map(renderRedlineItem).join('')}</div>
          </details>
        ` : ''}
      </div>

      <div class="section-head">
        <h2 class="section-title">左侧金字塔触发位 & 右侧确认铁律</h2>
        <span class="section-sub">常备 ≥30% 现金安全垫</span>
      </div>
      <div class="card">${pyramidHtml}</div>

      <div class="section-head">
        <h2 class="section-title">未来 30 天制度日历预警</h2>
        <span class="section-sub mono">${esc(cal.dateStr)}</span>
      </div>
      <div class="card">${calHtml}</div>

      <div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
        <div>
          <div style="font-size:13px;font-weight:700;">12 份规则文档科学审校溯源</div>
          <div style="font-size:11.5px;color:var(--text-muted);">查看合并的 10 组重复项与剔除的 5 类无依据内容</div>
        </div>
        <button class="btn-ai-mini" id="btnAuditStrategy" type="button">审校说明</button>
      </div>

      <div class="disclaimer-box">${esc(s.disclaimer)}</div>
    `;

    const btnAuditStrategy = document.getElementById('btnAuditStrategy');
    if (btnAuditStrategy) btnAuditStrategy.addEventListener('click', () => openSheet('sheetAudit'));
  }

  /* ==================== 审计说明抽屉渲染 ==================== */
  function renderAuditDrawer() {
    const body = document.getElementById('auditBody');
    const a = window.AUDIT_DATA;
    if (!body || !a) return;

    const prunedHtml = a.prunedCategories.map((cat) => `
      <div class="audit-card">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong>${esc(cat.category)}</strong>
          <span class="status-chip status-alert">${esc(cat.severity)}</span>
        </div>
        <ul>${cat.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        <div style="color:var(--gold);font-size:11.5px;">剔除依据：${esc(cat.reason)}</div>
      </div>
    `).join('');

    const mergedHtml = a.mergedDuplicates.map((m) => `
      <div class="audit-card">
        <strong>${esc(m.topic)}</strong> <span class="mono" style="color:var(--text-muted)">（重复 ${m.occurrences} 次 · 文档 ${m.docs.join('/')}）</span>
        <div style="margin-top:4px;color:var(--text-secondary)">${esc(m.resolution)}</div>
      </div>
    `).join('');

    const proxiesHtml = a.publicProxies.map((p) => `
      <div class="audit-card">
        <div><strong>${esc(p.original)}</strong> <span style="color:var(--text-muted)">(${esc(p.sourceDoc)})</span></div>
        <div style="margin-top:3px;color:var(--c-neutral);font-weight:600;">公开代理：${esc(p.proxy)}</div>
        <div style="margin-top:3px;display:flex;justify-content:space-between;align-items:center;">
          <span style="color:var(--text-muted);font-size:11px;">${esc(p.provider)}</span>
          <a class="verify-link" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">官方源 ↗</a>
        </div>
      </div>
    `).join('');

    const conflictsHtml = a.conflictResolutions.map((c) => `
      <div class="audit-card">
        <div><strong>张力：</strong>${esc(c.tension)}</div>
        <div style="margin-top:4px;color:var(--text-secondary)"><strong>逻辑统一：</strong>${esc(c.resolution)}</div>
      </div>
    `).join('');

    body.innerHTML = `
      <div class="audit-card" style="border-color:var(--gold-border);">
        已对 Google Drive 中全部 <strong>${a.summary.sourceDocsCount} 份文档（${a.summary.totalLinesAudited} 行，覆盖 ${a.summary.timeSpan}）</strong> 完成去重与严谨度审校：合并 <strong>${a.summary.mergedDuplicateGroups} 组</strong> 重复规则，剔除 <strong>${a.summary.prunedCategories} 类</strong> 缺乏科学依据或错误内容，并将 <strong>${a.summary.publicProxyMappings} 项</strong> 付费指标映射为 100% 免费可查证公开源。
      </div>
      <div class="audit-block"><h3>一、剔除的不合理 / 错误 / 不可查证内容</h3>${prunedHtml}</div>
      <div class="audit-block"><h3>二、合并的跨文档重复规则（10 组）</h3>${mergedHtml}</div>
      <div class="audit-block"><h3>三、付费终端指标 → 公开可查证代理映射（9 项）</h3>${proxiesHtml}</div>
      <div class="audit-block"><h3>四、跨文档观点矛盾的逻辑边界澄清（4 组）</h3>${conflictsHtml}</div>
    `;
  }

  function renderAll() {
    updateSyncBadge();
    renderOverviewTab();
    renderDataTab();
    renderChainsTab();
    renderNewsTab();
    renderStrategyTab();
  }

  function switchTab(tabName) {
    // Tapping already-active tab smoothly returns to top (native iOS convention)
    if (state.activeTab === tabName) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    state.tabScrollPos[state.activeTab] = window.scrollY;
    state.activeTab = tabName;
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.getAttribute('data-tab') === tabName));
    const restoreY = state.tabScrollPos[tabName] || 0;
    window.scrollTo({ top: restoreY, behavior: 'instant' });
  }

  function refreshSettingsUi() {
    const s = window.LiveFetcher.loadSettings();
    document.getElementById('cfgAiProvider').value = s.aiProvider || 'gemini';
    document.getElementById('cfgAiKey').value = s.aiApiKey || '';
    document.getElementById('cfgAiModel').value = s.aiModel || '';
    document.getElementById('cfgGhToken').value = s.githubToken || '';

    const badge = document.getElementById('aiStatusBadge');
    if (badge) {
      const enabled = Boolean((s.aiApiKey || '').trim());
      badge.textContent = enabled ? 'AI 拆解已启用' : '仅用内置规则';
      badge.className = `status-chip ${enabled ? 'status-watch' : 'status-calm'}`;
    }

    const ghDetails = document.getElementById('detailsGhActions');
    if (ghDetails && (s.githubToken || '').trim()) {
      ghDetails.open = true;
    }

    const clearBtn = document.getElementById('btnClearSecrets');
    if (clearBtn) {
      clearBtn.style.display = hasAnySecrets() ? 'block' : 'none';
      clearBtn.classList.remove('confirming');
      clearBtn.textContent = '清除本机已保存密钥';
      clearTimeout(state.clearConfirmTimer);
    }
  }

  function openSheet(id) {
    const sheet = document.getElementById(id);
    if (!sheet) return;
    if (id === 'sheetAudit') renderAuditDrawer();
    if (id === 'sheetSettings') refreshSettingsUi();
    sheet.classList.add('open');
  }

  function closeSheet(id) {
    const sheet = document.getElementById(id);
    if (sheet) sheet.classList.remove('open');
  }

  function closeAllSheets() {
    document.querySelectorAll('.sheet-backdrop.open').forEach((s) => s.classList.remove('open'));
  }

  async function runRefresh(silent) {
    const btn = document.getElementById('btnLiveRefresh');
    const dot = document.getElementById('syncDot');
    if (btn.classList.contains('loading')) return;
    btn.classList.add('loading');
    dot.classList.add('syncing');
    if (!silent) showToast('正在直连全球公开数据源实时刷新...');

    try {
      const res = await window.LiveFetcher.performInstantRefresh(state.market, state.news);
      state.market = res.market;
      state.news = res.news;
      recomputeAll();
      // Preserve exact scroll position when silently refreshing so reading is never interrupted
      const savedY = window.scrollY;
      renderAll();
      if (silent) window.scrollTo({ top: savedY, behavior: 'instant' });
      if (!silent) {
        const ch = res.refreshedChannels.slice(0, 3).join(' · ') || '快照校验完成';
        showToast(`实时更新完成（刷新 ${res.updatedMetricsCount} 项指标 · ${ch}）`);
      }
    } catch (err) {
      if (!silent) showToast(`刷新异常：${err.message}`);
    } finally {
      btn.classList.remove('loading');
      dot.classList.remove('syncing');
    }
  }

  function applyTheme(theme, silent) {
    const next = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    if (!silent) {
      try {
        localStorage.setItem('gmc_theme_v1', next);
      } catch {}
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'light' ? '#F7F5F0' : '#080A0D');
    const sun = document.getElementById('themeIconSun');
    const moon = document.getElementById('themeIconMoon');
    if (sun) sun.style.display = next === 'dark' ? 'block' : 'none';
    if (moon) moon.style.display = next === 'light' ? 'block' : 'none';
    if (state.market && state.thermo) {
      const savedY = window.scrollY;
      renderAll();
      window.scrollTo({ top: savedY, behavior: 'instant' });
    }
    if (!silent) {
      showToast(next === 'light' ? '已切换至白天纸感模式' : '已切换至夜间终端模式');
    }
  }

  async function bootstrap() {
    applyTheme(currentTheme(), true);

    // Bind Navigation
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    });

    document.getElementById('btnLiveRefresh').addEventListener('click', () => runRefresh(false));
    document.getElementById('btnThemeToggle').addEventListener('click', () => {
      applyTheme(currentTheme() === 'dark' ? 'light' : 'dark', false);
    });
    document.getElementById('btnOpenSettings').addEventListener('click', () => openSheet('sheetSettings'));

    const btnAuditSettings = document.getElementById('btnAuditFromSettings');
    if (btnAuditSettings) {
      btnAuditSettings.addEventListener('click', () => {
        closeSheet('sheetSettings');
        openSheet('sheetAudit');
      });
    }

    document.querySelectorAll('[data-close-sheet]').forEach((btn) => {
      btn.addEventListener('click', () => closeSheet(btn.getAttribute('data-close-sheet')));
    });

    document.querySelectorAll('.sheet-backdrop').forEach((bg) => {
      bg.addEventListener('click', (e) => {
        if (e.target === bg) bg.classList.remove('open');
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllSheets();
    });

    document.getElementById('btnSaveSettings').addEventListener('click', () => {
      window.LiveFetcher.saveSettings({
        aiProvider: document.getElementById('cfgAiProvider').value,
        aiApiKey: document.getElementById('cfgAiKey').value.trim(),
        aiModel: document.getElementById('cfgAiModel').value.trim(),
        githubToken: document.getElementById('cfgGhToken').value.trim()
      });
      closeSheet('sheetSettings');
      if (state.market) renderNewsTab(); // Immediately show/hide AI buttons on news cards
      showToast('设置已保存至本机浏览器');
    });

    // Two-step guarded destructive clear (会丢东西的难误碰)
    const clearBtn = document.getElementById('btnClearSecrets');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (!clearBtn.classList.contains('confirming')) {
          clearBtn.classList.add('confirming');
          clearBtn.textContent = '再次点击确认清除本机密钥（防误触）';
          clearTimeout(state.clearConfirmTimer);
          state.clearConfirmTimer = setTimeout(() => {
            clearBtn.classList.remove('confirming');
            clearBtn.textContent = '清除本机已保存密钥';
          }, 3500);
          return;
        }
        clearTimeout(state.clearConfirmTimer);
        window.LiveFetcher.saveSettings({ aiApiKey: '', aiModel: '', githubToken: '' });
        refreshSettingsUi();
        if (state.market) renderNewsTab();
        showToast('已清除本机保存的全部密钥');
      });
    }

    document.getElementById('btnTriggerActions').addEventListener('click', async () => {
      const now = Date.now();
      if (now < state.actionsCooldownUntil) {
        showToast('云端任务刚触发，请稍候片刻再试');
        return;
      }
      try {
        await window.LiveFetcher.triggerGitHubActionsWorkflow();
        state.actionsCooldownUntil = now + 15000;
        showToast('已触发云端全量同步，约 30 秒后自动生效');
      } catch (err) {
        showToast(err.message);
      }
    });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    // Initial snapshot load
    try {
      const ts = Date.now();
      const [mRes, nRes] = await Promise.all([
        fetch(`./data/market_data.json?t=${ts}`),
        fetch(`./data/news_data.json?t=${ts}`)
      ]);
      state.market = await mRes.json();
      state.news = await nRes.json();
      recomputeAll();
      renderAll();

      // 能替人做的就直接做：快照超过 15 分钟自动后台静默刷新，不打断阅读
      const snapTime = state.market && state.market.updated_at ? new Date(state.market.updated_at).getTime() : 0;
      if (!snapTime || (Date.now() - snapTime > 15 * 60 * 1000)) {
        setTimeout(() => runRefresh(true), 600);
      }
    } catch (err) {
      document.getElementById('tab-overview').innerHTML = `<div class="card">初始化数据加载失败：${esc(err.message)}，请点击右上角“刷新”重试。</div>`;
    }
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})();
