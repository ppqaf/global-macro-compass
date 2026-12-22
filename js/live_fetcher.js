/**
 * 极速双层实时刷新引擎 + 可选 GitHub Actions 触发 + 可选 BYOK AI 深度拆解
 * 全部密钥仅保存在本机浏览器 localStorage，不上传任何第三方服务器。
 */
(function (global) {
  'use strict';

  const STORAGE_KEY_SETTINGS = 'gmc_user_settings_v1';

  function loadSettings() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY_SETTINGS) || '{}');
    } catch {
      return {};
    }
  }

  function saveSettings(obj) {
    const merged = { ...loadSettings(), ...obj };
    localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(merged));
    return merged;
  }

  async function fetchJsonWithTimeout(url, timeoutMs = 5500) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * 零跨域脚本加载腾讯财经实时行情（A股成交额、沪深300/中证1000/创业板、恒指/恒科、美股三大指数）
   */
  function fetchTencentLiveScript() {
    return new Promise((resolve) => {
      const codes = ['sh000001', 'sz399001', 'sh000300', 'sh000852', 'sz399006', 'hkHSI', 'hkHSTECH', 'usINX', 'usNDX', 'usDJI'];
      const script = document.createElement('script');
      script.charset = 'gbk';
      script.src = `https://qt.gtimg.cn/q=${codes.join(',')}&_t=${Date.now()}`;
      const timer = setTimeout(() => {
        cleanup();
        resolve(null);
      }, 4500);

      function cleanup() {
        clearTimeout(timer);
        if (script.parentNode) script.parentNode.removeChild(script);
      }

      script.onload = () => {
        const result = {};
        codes.forEach((code) => {
          const raw = window[`v_${code}`];
          if (typeof raw === 'string' && raw.includes('~')) {
            const p = raw.split('~');
            const f = (idx) => {
              const v = parseFloat(p[idx]);
              return Number.isFinite(v) ? v : null;
            };
            result[code] = {
              price: f(3),
              prevClose: f(4),
              chgPct: f(32),
              amountWan: f(37),
              pe: f(39)
            };
          }
        });
        cleanup();
        resolve(result);
      };
      script.onerror = () => {
        cleanup();
        resolve(null);
      };
      document.head.appendChild(script);
    });
  }

  /**
   * 精确 ICE DXY 美元指数几何加权公式（基于原生 CORS 汇率 API）
   */
  function computeIceDxy(rates) {
    if (!rates || !rates.EUR || !rates.JPY || !rates.GBP || !rates.CAD || !rates.SEK || !rates.CHF) return null;
    const eurusd = 1 / rates.EUR;
    const gbpusd = 1 / rates.GBP;
    const dxy =
      50.14348112 *
      Math.pow(eurusd, -0.576) *
      Math.pow(rates.JPY, 0.136) *
      Math.pow(gbpusd, -0.119) *
      Math.pow(rates.CAD, 0.091) *
      Math.pow(rates.SEK, 0.042) *
      Math.pow(rates.CHF, 0.036);
    return Number.isFinite(dxy) ? Math.round(dxy * 100) / 100 : null;
  }

  /**
   * 执行前端极速一键实时更新（并行直连多个原生 CORS / JSONP 公开数据源 + 拉取最新 Actions 快照）
   */
  async function performInstantRefresh(currentMarket, currentNews) {
    const ts = Date.now();
    const todayStr = new Date().toISOString().slice(0, 10);
    let updatedMetricsCount = 0;
    const refreshedChannels = [];

    // 1. 拉取最新静态快照（防止旧缓存）
    let market = currentMarket ? JSON.parse(JSON.stringify(currentMarket)) : null;
    let news = currentNews ? JSON.parse(JSON.stringify(currentNews)) : null;

    const [snapMarket, snapNews, fxRes, btcRes, debtRes, tencentRes, rssRes] = await Promise.allSettled([
      fetchJsonWithTimeout(`./data/market_data.json?t=${ts}`, 5000),
      fetchJsonWithTimeout(`./data/news_data.json?t=${ts}`, 5000),
      fetchJsonWithTimeout('https://open.er-api.com/v6/latest/USD', 4500),
      fetchJsonWithTimeout('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,pax-gold&vs_currencies=usd&include_24hr_change=true', 4500),
      fetchJsonWithTimeout('https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/debt_to_penny?sort=-record_date&page[size]=1', 5000),
      fetchTencentLiveScript(),
      fetchJsonWithTimeout('https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.cnbc.com%2Fid%2F20910258%2Fdevice%2Frss%2Frss.html', 4500)
    ]);

    if (snapMarket.status === 'fulfilled' && snapMarket.value && snapMarket.value.indicators) {
      market = snapMarket.value;
      refreshedChannels.push('GitHub最新快照');
    }
    if (snapNews.status === 'fulfilled' && snapNews.value && snapNews.value.items) {
      news = snapNews.value;
    }

    if (!market || !market.indicators) {
      throw new Error('未能加载基础数据快照，请检查网络连接。');
    }
    const ind = market.indicators;

    // 2. 合并原生 CORS 汇率 + 精确计算实时 DXY
    if (fxRes.status === 'fulfilled' && fxRes.value && fxRes.value.rates) {
      const r = fxRes.value.rates;
      if (r.JPY && ind.usdjpy) {
        ind.usdjpy.value = Math.round(r.JPY * 100) / 100;
        ind.usdjpy.as_of = todayStr;
        updatedMetricsCount++;
      }
      if (r.CNY && ind.usdcny) {
        ind.usdcny.value = Math.round(r.CNY * 10000) / 10000;
        ind.usdcny.as_of = todayStr;
        updatedMetricsCount++;
      }
      const liveDxy = computeIceDxy(r);
      if (liveDxy && ind.dxy) {
        ind.dxy.value = liveDxy;
        ind.dxy.as_of = todayStr;
        updatedMetricsCount++;
      }
      refreshedChannels.push('全球外汇/DXY');
    }

    // 3. 合并 CoinGecko 实时 BTC & 锚定黄金现货参考 (PAX Gold 1:1 伦敦实物金)
    if (btcRes.status === 'fulfilled' && btcRes.value) {
      if (btcRes.value.bitcoin && btcRes.value.bitcoin.usd && ind.btc) {
        ind.btc.value = Math.round(btcRes.value.bitcoin.usd * 100) / 100;
        if (typeof btcRes.value.bitcoin.usd_24h_change === 'number') {
          ind.btc.chg_1d = Math.round(btcRes.value.bitcoin.usd_24h_change * 100) / 100;
        }
        ind.btc.as_of = todayStr;
        updatedMetricsCount++;
      }
      if (btcRes.value['pax-gold'] && btcRes.value['pax-gold'].usd && ind.gold) {
        const gPrice = Math.round(btcRes.value['pax-gold'].usd * 10) / 10;
        // Sanity check: PAXG tracks 1 troy oz spot gold tightly
        if (gPrice > 1500 && gPrice < 10000) {
          ind.gold.value = gPrice;
          if (typeof btcRes.value['pax-gold'].usd_24h_change === 'number') {
            ind.gold.chg_1d = Math.round(btcRes.value['pax-gold'].usd_24h_change * 100) / 100;
          }
          if (ind.oil && ind.oil.value > 0 && ind.gold_oil_ratio) {
            ind.gold_oil_ratio.value = Math.round((gPrice / ind.oil.value) * 100) / 100;
          }
          ind.gold.as_of = todayStr;
          updatedMetricsCount++;
        }
      }
      refreshedChannels.push('BTC/实物金价');
    }

    // 4. 合并美国财政部每日精确国债总额
    if (debtRes.status === 'fulfilled' && debtRes.value && debtRes.value.data && debtRes.value.data[0]) {
      const row = debtRes.value.data[0];
      const tot = parseFloat(row.tot_pub_debt_out_amt);
      if (Number.isFinite(tot) && ind.total_debt) {
        ind.total_debt.value = Math.round((tot / 1e12) * 100) / 100;
        ind.total_debt.as_of = row.record_date;
        updatedMetricsCount++;
        refreshedChannels.push('美财政部国债');
      }
    }

    // 5. 合并腾讯实时行情（A股两市成交额、沪深300、中证1000、创业板、恒指、美股标普/纳指）
    if (tencentRes.status === 'fulfilled' && tencentRes.value) {
      const tc = tencentRes.value;
      const shAmt = (tc.sh000001 && tc.sh000001.amountWan) || 0;
      const szAmt = (tc.sz399001 && tc.sz399001.amountWan) || 0;
      if (shAmt + szAmt > 0 && ind.a_share_turnover_trillion) {
        ind.a_share_turnover_trillion.value = Math.round(((shAmt + szAmt) / 1e8) * 100) / 100;
        ind.a_share_turnover_trillion.as_of = todayStr;
        updatedMetricsCount++;
      }
      if (tc.sh000300 && tc.sh000300.price && ind.csi300) {
        ind.csi300.value = tc.sh000300.price;
        if (tc.sh000300.chgPct !== null) ind.csi300.chg_1d = tc.sh000300.chgPct;
        ind.csi300.as_of = todayStr;
        updatedMetricsCount++;
      }
      if (tc.sh000852 && tc.sh000852.price && ind.csi1000) {
        ind.csi1000.value = tc.sh000852.price;
        if (tc.sh000852.chgPct !== null) ind.csi1000.chg_1d = tc.sh000852.chgPct;
        updatedMetricsCount++;
      }
      if (tc.sz399006 && tc.sz399006.price && ind.chinext) {
        ind.chinext.value = tc.sz399006.price;
        if (tc.sz399006.chgPct !== null) ind.chinext.chg_1d = tc.sz399006.chgPct;
        updatedMetricsCount++;
      }
      if (tc.hkHSI && tc.hkHSI.price && ind.hsi) {
        ind.hsi.value = tc.hkHSI.price;
        if (tc.hkHSI.chgPct !== null) ind.hsi.chg_1d = tc.hkHSI.chgPct;
        updatedMetricsCount++;
      }
      if (tc.usINX && tc.usINX.price && ind.spx) {
        ind.spx.value = tc.usINX.price;
        if (tc.usINX.chgPct !== null) ind.spx.chg_1d = tc.usINX.chgPct;
        if (ind.spx_52w_high && ind.spx_52w_high.value > 0 && ind.spx_drawdown_52w) {
          ind.spx_drawdown_52w.value = Math.round(((tc.usINX.price - ind.spx_52w_high.value) / ind.spx_52w_high.value) * 10000) / 100;
        }
        updatedMetricsCount++;
      }
      if (tc.usNDX && tc.usNDX.price && ind.ndx) {
        ind.ndx.value = tc.usNDX.price;
        if (tc.usNDX.chgPct !== null) ind.ndx.chg_1d = tc.usNDX.chgPct;
        if (ind.ndx_52w_high && ind.ndx_52w_high.value > 0 && ind.ndx_drawdown_52w) {
          ind.ndx_drawdown_52w.value = Math.round(((tc.usNDX.price - ind.ndx_52w_high.value) / ind.ndx_52w_high.value) * 10000) / 100;
        }
        updatedMetricsCount++;
      }
      refreshedChannels.push('A股/港股/美股实时行情');
    }

    // 6. 合并实时 CNBC RSS 快讯（去重前置）
    let newNewsCount = 0;
    if (rssRes.status === 'fulfilled' && rssRes.value && Array.isArray(rssRes.value.items) && news && Array.isArray(news.items)) {
      const existingTitles = new Set(news.items.map((x) => (x.title || '').toLowerCase().slice(0, 40)));
      const incoming = [];
      rssRes.value.items.slice(0, 8).forEach((it) => {
        const key = (it.title || '').toLowerCase().slice(0, 40);
        if (key && !existingTitles.has(key)) {
          existingTitles.add(key);
          incoming.push({
            title: it.title,
            summary: (it.description || '').replace(/<[^>]+>/g, '').slice(0, 220),
            url: it.link,
            source: 'CNBC Economy (实时直连)',
            source_tier: 2,
            lang: 'en',
            published_at: it.pubDate ? new Date(it.pubDate).toISOString() : new Date().toISOString()
          });
        }
      });
      if (incoming.length > 0) {
        news.items = [...incoming, ...news.items].slice(0, 40);
        newNewsCount = incoming.length;
        refreshedChannels.push(`实时快讯+${incoming.length}`);
      }
    }

    market.live_refreshed_at = new Date().toISOString();
    market.fetch_mode = updatedMetricsCount > 0 ? 'hybrid_live_client' : 'github_actions_snapshot';

    return {
      market,
      news,
      updatedMetricsCount,
      newNewsCount,
      refreshedChannels
    };
  }

  /**
   * 可选：远程触发 GitHub Actions 全量数据重跑（需要用户自行在设置中填入本地 PAT）
   */
  async function triggerGitHubActionsWorkflow() {
    const s = loadSettings();
    const token = (s.githubToken || '').trim();
    const repo = (s.githubRepo || 'ppqaf/global-macro-compass').trim();
    if (!token) {
      throw new Error('请先在“设置”中填入具有 actions:write 权限的 GitHub Fine-Grained Token。');
    }
    const url = `https://api.github.com/repos/${repo}/actions/workflows/update-data.yml/dispatches`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ ref: 'main' })
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`触发失败 (HTTP ${res.status}): ${txt.slice(0, 140)}`);
    }
    return true;
  }

  /**
   * 可选 BYOK AI 深度宏观拆解（支持 Gemini / DeepSeek / OpenAI 兼容接口，完全客户端直连）
   */
  async function runAiEventAnalysis(headlineObj, thermo) {
    const s = loadSettings();
    const provider = s.aiProvider || 'gemini';
    const apiKey = (s.aiApiKey || '').trim();
    if (!apiKey) {
      throw new Error('请先在右上角“设置”中配置你自己的免费 Gemini 或 DeepSeek/OpenAI API Key（仅存于本机）。');
    }

    const d = thermo.derived;
    const prompt = `你是一位严谨、客观、拒绝情绪化与玄学的全球宏观首席策略官。请基于以下实时宏观状态，对这则最新全球财经政策/事件做四级因果链深度拆解：

【当前全球实时宏观底盘】
- 全局宏观风险温度：${thermo.globalTemp}°（${thermo.globalZone.label}）
- 10Y美债：${d.us10y.toFixed(2)}%（4.7%警戒），30Y美债：${d.us30y.toFixed(2)}%（5.0%警戒），10Y-2Y利差：${d.t10y2y.toFixed(2)}%
- 标普ERP：${d.spxErp.toFixed(2)}%，沪深300 ERP：+${d.csi300Erp.toFixed(2)}%，A股日成交额：${d.aShareTurnover.toFixed(2)}万亿
- DXY：${d.dxy.toFixed(2)}，USD/JPY：${d.usdjpy.toFixed(1)}，VIX：${d.vix.toFixed(1)}，黄金：$${Math.round(d.gold)}（${d.goldCrisisLabel}）

【待拆解事件】
标题：${headlineObj.title}
来源：${headlineObj.source}
摘要：${headlineObj.summary || '无'}

请用精炼中文输出（不超过 320 字），严格包含 4 点：
1. 事件实质与预期差判断；
2. 利率/流动性/汇率核心传导链条；
3. 对美股、A/港股、黄金、美债现金四大资产的具体影响方向；
4. 稳健周期配置者的风控核查点（客观中性，不作收益承诺）。`;

    if (provider === 'gemini') {
      const model = (s.aiModel || 'gemini-2.0-flash').trim();
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 700 }
        })
      });
      if (!res.ok) throw new Error(`Gemini API 错误 (HTTP ${res.status})`);
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('Gemini 返回内容为空');
      return text;
    }

    // OpenAI / DeepSeek compatible endpoint
    const endpoint = (s.aiEndpoint || (provider === 'deepseek' ? 'https://api.deepseek.com/chat/completions' : 'https://api.openai.com/v1/chat/completions')).trim();
    const model = (s.aiModel || (provider === 'deepseek' ? 'deepseek-chat' : 'gpt-4o-mini')).trim();
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_tokens: 700,
        messages: [
          { role: 'system', content: '你是严谨客观的全球宏观周期分析师。' },
          { role: 'user', content: prompt }
        ]
      })
    });
    if (!res.ok) throw new Error(`AI API 错误 (HTTP ${res.status})`);
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content;
    if (!text) throw new Error('模型返回内容为空');
    return text;
  }

  global.LiveFetcher = {
    loadSettings,
    saveSettings,
    performInstantRefresh,
    triggerGitHubActionsWorkflow,
    runAiEventAnalysis
  };
})(window);
