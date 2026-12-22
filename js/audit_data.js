/**
 * 12份《投资小技巧系统梳理》文档去重、科学删减与公开代理映射审计数据
 * 所有规则均经金融经济学逻辑、统计可复现性与公开可查证性核验。
 */
window.AUDIT_DATA = {
  summary: {
    sourceDocsCount: 12,
    totalLinesAudited: 4346,
    timeSpan: '2024/05 – 2026/12',
    mergedDuplicateGroups: 10,
    prunedCategories: 5,
    publicProxyMappings: 9,
    conflictResolutions: 4
  },

  mergedDuplicates: [
    {
      topic: '金字塔分批建仓与倒金字塔止盈',
      docs: ['01', '02', '03', '10', '11', '12'],
      occurrences: 6,
      resolution: '统一收敛为标准宽基/核心资产仓位纪律：标普回调 ≥6.5% 起步（每跌 2.5–3% 加批）、纳指回调 ≥9% 起步（每跌 3.5% 加批）、优质龙头回调 20–30% 起步，固定预留 30% 现金缓冲，反弹至成本区上方倒金字塔回收弹药。'
    },
    {
      topic: '美股月度季节性、缴税日、回购静默与圣诞行情',
      docs: ['01', '02', '03', '06', '08', '10', '12'],
      occurrences: 7,
      resolution: '统一按长周期可复现制度性现金流口径合并：重点监测 4/15 个税日、9/15 企业季税日、季报前 4 周回购静默黑窗、11 月回购活跃窗及圣诞 7 日窗口（11 月中 VIX≥18 时严防年末回落）。'
    },
    {
      topic: '美债 4.7% / 5.0% 警戒线与久期分层',
      docs: ['02', '03', '04', '06', '07', '10', '11'],
      occurrences: 7,
      resolution: '合并为“美债利率警戒与久期配置”单一模块：10Y 逼近 4.7% 监控基差交易去杠杆与政策干预底线；30Y 突破 5.0% 触发估值杀伤预警；久期严格按短债(SGOV/BIL)防守、长债(TLT)博降息周期分层。'
    },
    {
      topic: '中证 500/1000 期指（IC/IM）贴水滚仓与禁区',
      docs: ['01', '02', '06', '07', '12'],
      occurrences: 5,
      resolution: '合并并强制绑定双风控铁律：仅在非单边熊市、贴水扩大至高位时展期锁基差；确认单边下跌熊市中严禁滚期指吃贴水，禁止把贴水替代品做高频高抛低吸。'
    },
    {
      topic: '黄金危机上下半场（先跌后涨与股金分家）',
      docs: ['02', '04', '05', '06'],
      occurrences: 4,
      resolution: '合并为黄金危机两阶段监测规则：上半场（流动性挤兑、股金同跌）现金为王；下半场（15–20 个交易日后恐慌消化或股跌金涨“分家”）切入黄金与避险资产。'
    },
    {
      topic: '哈里·布朗永久组合（25%×4 再平衡）',
      docs: ['03', '05', '11'],
      occurrences: 3,
      resolution: '确立为本看板策略引擎的基准锚：权益 / 长期国债 / 黄金 / 现金短债各 25% 基准，单类偏离至 35%/15% 触发硬性再平衡，并根据四大资产实时温度在纪律区间内动态偏离。'
    },
    {
      topic: '右侧筑底三特征与抄底确认',
      docs: ['02', '03', '04'],
      occurrences: 3,
      resolution: '合并为统一右侧确认核对清单：缩量下跌 + 假破位收回 + 指数连续 3 个交易日不创新低 + 跌停家数降至 <10 家（恐慌出清）。'
    },
    {
      topic: '中国持有美债与比利时/卢森堡托管口径',
      docs: ['02', '05'],
      occurrences: 2,
      resolution: '合并为 US Treasury TIC 数据解读注解：跟踪外资减持美债趋势时必须合并核验托管账户变动，避免单看直持名义值误判。'
    },
    {
      topic: '凯利公式（连续资产版 vs 离散止损版）',
      docs: ['01', '09'],
      occurrences: 2,
      resolution: '清晰区隔使用边界并强制采用 Half-Kelly 保守上限：组合配置参考连续版 (μ−r)/σ²，单笔交易参考离散版 p/a−q/b，严禁按极端参数套用 >100% 杠杆仓位。'
    },
    {
      topic: '跨市场“乌龙指”识别标准',
      docs: ['01', '12'],
      occurrences: 2,
      resolution: '仅保留符合一价定律的跨市场核验逻辑（B 市场同标的纹丝不动方可确认流动性误杀），不鼓励无对冲盲目挂极端低价单。'
    }
  ],

  prunedCategories: [
    {
      category: '一、玄学与无科学依据内容',
      severity: '剔除',
      items: [
        '加密货币月相指标（新月跌满月涨）、孙宇晨玄学（文档12）',
        '“丙午年甲午月，火能量巅峰之月”解释市场下跌（文档03）',
        '“下午 2:30 手动打新中签率特别高”（文档06）',
        '“三七规律”附会超弦理论与宇宙维度（文档12，仅保留七成仓+三成现金风控内核）',
        '“脱衣舞娘指数 / 问公主”（文档11）'
      ],
      reason: '纯属迷信、幸存者偏差或非理性段子；A 股打新配号为交易所随机摇号，下单时间不影响中签概率。'
    },
    {
      category: '二、客观事实错误、数学公式反写与严重夸大',
      severity: '剔除/纠偏',
      items: [
        '巨无霸 PPP 公式方向写反：直接标价法下误写“理论汇率 > 实际汇率则本币低估”（文档05）',
        '杠杆 ETF 表格将 VXX / VXZ / UVXY 误标为“做空恐慌指数”（文档07，实际为做多波动率）',
        '“世界杯结束后 3 个月内美股通常迎来 30%+ 大反弹”（文档03）',
        '“美国可交易国债规模约 1.3 万亿美元”（文档10，实际存量已超 28 万亿美元）',
        '香港企业利得税标准税率误写为 16.25%（文档06，实际为 16.5%）；“芝商所上调杠杆比例”（实为上调保证金、降低杠杆）',
        '“涨跌家数指标精准度高达 95%”（文档12）'
      ],
      reason: '存在明显数学/金融事实错误或夸大宣传（涨跌家数在单边牛熊中持续钝化，无严谨样本外 95% 胜率依据）。'
    },
    {
      category: '三、单一 KOL 主观年份算命与极小样本过拟合',
      severity: '剔除',
      items: [
        '“预测 2027 年 7–9 月爆发全球金融危机，黄金 2027 年 9 月见底”（文档06）',
        '“比特币涨三年跌一年、本轮 2026 年底见底”（文档12）',
        '“A 股 3000 点以下可能回不去了”（文档02）',
        '“A 股 1 月涨全年都不好（仅 4 个样本）”（文档02）',
        '“超级 IPO 上市前 5 日统计（样本量 n=2）”（文档06）'
      ],
      reason: '缺乏统计显著性（n≤4 属于典型数据窥探/过拟合），且不同文档间对 2026 年美联储加息/降息的预言直接自相矛盾。'
    },
    {
      category: '四、情绪化短线口诀、灰产套利与高时效杂项',
      severity: '剔除',
      items: [
        '盘中顺口溜（早盘大跌买、尾盘大涨不追）、16 条炒股焚诀、隔夜持股“打一炮就跑”通达信公式（文档01/07/11）',
        '凯利公式算出 116% 仓位鼓吹上杠杆、“牛市第一阶段闭眼买靠信仰”、打板/地天板情绪博弈（文档08/09）',
        '境外城投债“返费”套利（8% 变 16%）、绕开 CRS 开户技巧（文档03/07）',
        '支付宝红包薅羊毛、融资买短融 ETF、具体单日 QDII 限购额度表（文档02/06/08/10）'
      ],
      reason: '短线口诀未经样本外检验；境外城投债返费属监管重点打击的高危灰产；平台额度与羊毛活动不具备长期模型价值。'
    },
    {
      category: '五、原文截断残缺或无法公开查证的条目',
      severity: '剔除',
      items: [
        'YouTube 美股博主准确率排名（口径与样本不可核验，文档06）',
        '仅剩标题或被微信拦截的条目：XLPL 派落指标、2332 投资法、巴菲特决策助手（文档04/06/07/09/10）',
        '非公开交易台猜测：国家队尾盘仅买 3 只 ETF、量化周二披露引发单次暴跌（文档04）'
      ],
      reason: '违背本看板“所有逻辑与数据公开可随时获取查证”的核心原则，不纳入计算与引用范围。'
    }
  ],

  publicProxies: [
    {
      original: '高盛波动率恐慌指数 (0–10分)',
      sourceDoc: '文档06',
      proxy: 'CBOE VIX 5 年滚动分位数 + 美联储政策周期过滤器（加息期 vs 降息/维持期）',
      provider: 'Yahoo Finance (^VIX) + FRED (FEDFUNDS / VIXCLS)',
      url: 'https://fred.stlouisfed.org/series/VIXCLS'
    },
    {
      original: 'UBS 全球非 AI 400 股票指数',
      sourceDoc: '文档05',
      proxy: '标普 500 等权 / 市值加权比值 (RSP ÷ SPY) 与道氏工业/运输背离 (DJI vs DJT)',
      provider: 'Yahoo Finance (RSP, SPY, ^DJI, ^DJT)',
      url: 'https://finance.yahoo.com/quote/RSP/'
    },
    {
      original: '投行内部企业回购 5 日滚动估算',
      sourceDoc: '文档05/06',
      proxy: '标普 500 财报季制度性回购静默窗口（3月中–4月中、6月中–7月中、9月中–10月中、12月中–1月中）',
      provider: 'S&P Dow Jones Indices 季度公开回购数据 + 财报日历',
      url: 'https://www.spglobal.com/spdji/en/'
    },
    {
      original: '对冲基金/散户仓位分位与 CTA 饱和度',
      sourceDoc: '文档07/12',
      proxy: '高收益债信用利差 (HY OAS) + 市场宽度 + VIX 期限结构 / CFTC 公开持仓报告',
      provider: 'FRED (BAMLH0A0HYM2) + CFTC COT 周报',
      url: 'https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm'
    },
    {
      original: '沪金主力平值期权隐含波动率 (IV)',
      sourceDoc: '文档02',
      proxy: 'CBOE 黄金波动率指数 (^GVZ)',
      provider: 'Yahoo Finance (^GVZ) / CBOE 公开指数',
      url: 'https://finance.yahoo.com/quote/%5EGVZ/'
    },
    {
      original: '万得微盘股指数 (8841431.WI)',
      sourceDoc: '文档03',
      proxy: '中证 1000 / 中证 2000 指数及大小盘剪刀差 (CSI1000 ÷ CSI300)',
      provider: '中证指数 / 腾讯行情 / Yahoo Finance (000852.SS, 000300.SS)',
      url: 'https://www.csindex.com.cn/'
    },
    {
      original: '同花顺全 A 市盈率与股债利差',
      sourceDoc: '文档04',
      proxy: '沪深 300 盈利收益率 (1 / PE) − 中国 10 年期国债收益率 (CN10Y)',
      provider: '中证指数 / 东方财富 / 中债信息网 (ChinaBond)',
      url: 'https://yield.chinabond.com.cn/'
    },
    {
      original: '白银银行间租赁利率 / 1Y 掉期率',
      sourceDoc: '文档02',
      proxy: '金银比 (Gold/Silver Ratio) + 现货/期货价格动量 + WGC/COMEX 公开库存',
      provider: 'Yahoo Finance (GC=F, SI=F) + CME Group 公开库存',
      url: 'https://www.cmegroup.com/clearing/operations-and-deliveries/nymex-delivery-notices.html'
    },
    {
      original: '未公开口径的美国主权债务压力估算',
      sourceDoc: '文档05',
      proxy: '美国财政部每日精确国债总额 + 联邦净利息支出 / 名义 GDP 比值',
      provider: 'US Treasury Fiscal Data API + FRED (GFDEGDQ188S, A091RC1Q027SBEA, GDP)',
      url: 'https://fiscaldata.treasury.gov/datasets/debt-to-the-penny/'
    }
  ],

  conflictResolutions: [
    {
      tension: '财报六要素基本面排雷（01/10） vs A股只做微盘股因子（03）',
      resolution: '按“核心-卫星”制度隔离：核心权益仓位严格遵循宽基指数或高自由现金流/净现金红利龙头；小盘风格仅作为流动性充裕期（成交额 > 1.5 万亿且避开 12–1 月、3–4 月年报雷区）的战术观测指标，不作为稳健配置的主仓依据。'
    },
    {
      tension: '左侧金字塔越跌越买（01/02/03） vs 抄底是谬误、只做右侧（04/06）',
      resolution: '建立“左侧估值定区间 + 右侧动量定加速”双轨制：仅在标的为永续宽基（标普/纳指/沪深300/黄金）且资产温度进入偏冷/极寒区间（<40°）时允许执行分批左侧金字塔；个股及高波动板块必须等待“跌停<10家 + 连续3日不新低”右侧信号确认。'
    },
    {
      tension: '美股选标普不选纳指（06） vs 美股核心资产就是科技（03）',
      resolution: '动态以利率与市场宽度裁决：当 10Y 美债 < 4.5% 且 RSP/SPY 宽度健康时，科技长久期估值阻力小；当 30Y 逼近 5.0% 或纳指相对标普过度拥挤时，稳健配置优先向标普 500 宽基及短债分散。'
    },
    {
      tension: '缩量前半段买小票（05） vs 缩量后期小票流动性枯竭暴跌（05）',
      resolution: '严格以全市场日成交额 1.5 万亿与跌停家数为硬门槛：成交额滑落至 1.5 万亿以下且跌幅扩散时，系统自动切换至“高股息红利 + 国债防守”姿态，不博弈缩量尾声的小盘流动性反弹。'
    }
  ]
};
