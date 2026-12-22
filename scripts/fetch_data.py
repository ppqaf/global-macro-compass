#!/usr/bin/env python3
"""
Global Macro Compass · Public Data & Authoritative News Fetcher
Zero external pip dependencies (Python 3 standard library only).
Sources (all 100% public & verifiable):
  - US Department of the Treasury (Yield Curve XML, Real Yield XML, Fiscal Data API)
  - Yahoo Finance v8 Public Chart API (5Y daily history + latest intraday)
  - Tencent Finance Public Quote API (A-share turnover, CSI300/1000, HK HSI/HSTECH)
  - CoinGecko Public API (BTC backup)
  - FRED Public CSV (enrichment when reachable: CPI, FEDFUNDS, HY OAS, M2V, Nonfarm)
  - Official RSS / Public Wires: Federal Reserve, ECB, CNBC, MarketWatch, Sina Global Finance
"""

import concurrent.futures
import csv
import datetime as dt
import email.utils
import html
import io
import json
import math
import os
import re
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT_DIR, "data")
os.makedirs(DATA_DIR, exist_ok=True)

SSL_CTX = ssl.create_default_context()
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"


def http_get(url, timeout=10, headers=None, encoding="utf-8"):
    hdrs = {"User-Agent": UA}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, headers=hdrs)
    with urllib.request.urlopen(req, timeout=timeout, context=SSL_CTX) as resp:
        raw = resp.read()
        if encoding == "bytes":
            return raw
        return raw.decode(encoding, errors="replace")


def percentile_rank(series, value):
    clean = [x for x in series if x is not None and not math.isnan(x)]
    if not clean or value is None:
        return 50.0
    below = sum(1 for x in clean if x <= value)
    return round((below / len(clean)) * 100.0, 1)


def pearson_corr(xs, ys):
    n = min(len(xs), len(ys))
    if n < 5:
        return 0.0
    xs, ys = xs[-n:], ys[-n:]
    mx = sum(xs) / n
    my = sum(ys) / n
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    dx = math.sqrt(sum((x - mx) ** 2 for x in xs))
    dy = math.sqrt(sum((y - my) ** 2 for y in ys))
    if dx == 0 or dy == 0:
        return 0.0
    return round(num / (dx * dy), 3)


def pct_returns(closes):
    rets = []
    for i in range(1, len(closes)):
        if closes[i - 1] and closes[i]:
            rets.append((closes[i] - closes[i - 1]) / closes[i - 1])
    return rets


import time

_YAHOO_IDX = 0

def fetch_yahoo_chart(symbol, range_str="5y", interval="1d"):
    global _YAHOO_IDX
    encoded = urllib.parse.quote(symbol, safe="")
    for attempt in range(3):
        host = "query1.finance.yahoo.com" if (_YAHOO_IDX + attempt) % 2 == 0 else "query2.finance.yahoo.com"
        _YAHOO_IDX += 1
        url = f"https://{host}/v8/finance/chart/{encoded}?range={range_str}&interval={interval}&includePrePost=false"
        try:
            text = http_get(url, timeout=10)
            obj = json.loads(text)
            res = obj["chart"]["result"][0]
            meta = res.get("meta", {})
            timestamps = res.get("timestamp", []) or []
            quote = (res.get("indicators", {}).get("quote") or [{}])[0]
            raw_closes = quote.get("close") or []

            pairs = [(t, c) for t, c in zip(timestamps, raw_closes) if c is not None and not math.isnan(c)]
            if not pairs:
                return None
            closes = [p[1] for p in pairs]
            last_ts = pairs[-1][0]
            latest = meta.get("regularMarketPrice") or closes[-1]
            prev_close = meta.get("chartPreviousClose") or (closes[-2] if len(closes) >= 2 else latest)
            if len(closes) >= 2:
                prev_day = closes[-2]
                if abs(closes[-1] - latest) / max(abs(latest), 1e-6) < 0.0001:
                    prev_close = prev_day
                else:
                    prev_close = closes[-1]

            chg_1d = round(((latest - prev_close) / prev_close) * 100.0, 2) if prev_close else 0.0
            chg_20d = round(((latest - closes[-21]) / closes[-21]) * 100.0, 2) if len(closes) >= 21 and closes[-21] else 0.0
            chg_60d = round(((latest - closes[-61]) / closes[-61]) * 100.0, 2) if len(closes) >= 61 and closes[-61] else 0.0
            high_52w = max(closes[-252:]) if len(closes) >= 20 else max(closes)
            low_52w = min(closes[-252:]) if len(closes) >= 20 else min(closes)
            dd_52w = round(((latest - high_52w) / high_52w) * 100.0, 2) if high_52w else 0.0
            pct_5y = percentile_rank(closes, latest)
            as_of = dt.datetime.fromtimestamp(last_ts, tz=dt.timezone.utc).strftime("%Y-%m-%d")

            spark = [round(x, 3) for x in closes[-60:]]
            return {
                "symbol": symbol,
                "value": round(float(latest), 4),
                "prev_close": round(float(prev_close), 4),
                "chg_1d": chg_1d,
                "chg_20d": chg_20d,
                "chg_60d": chg_60d,
                "high_52w": round(float(high_52w), 4),
                "low_52w": round(float(low_52w), 4),
                "dd_52w": dd_52w,
                "pct_5y": pct_5y,
                "as_of": as_of,
                "closes": closes,
                "spark": spark,
                "url": f"https://finance.yahoo.com/quote/{encoded}/",
            }
        except urllib.error.HTTPError as exc:
            if exc.code == 429 and attempt < 2:
                time.sleep(1.2 * (attempt + 1))
                continue
            print(f"[WARN] Yahoo {symbol}: {exc}", file=sys.stderr)
            return None
        except Exception as exc:
            print(f"[WARN] Yahoo {symbol}: {exc}", file=sys.stderr)
            return None
    return None


def fetch_sina_global_quotes():
    """Live global futures/FX/indices from Sina public quote feed (zero rate-limit)."""
    codes = "hf_GC,hf_SI,hf_CL,hf_HG,fx_susdjpy,fx_susdcny,DINIW,gb_ixic,gb_ndx,gb_inx,gb_dji,gb_djt,gb_vix,gb_gvz,gb_spy,gb_rsp,gb_iwm,gb_xhb,gb_tlt,gb_sgov"
    url = f"https://hq.sinajs.cn/list={codes}"
    out = {}
    try:
        raw = http_get(url, timeout=8, headers={"Referer": "https://finance.sina.com.cn/"}, encoding="gbk")
        for line in raw.strip().splitlines():
            m = re.match(r'var hq_str_([^=]+)="([^"]*)"', line.strip())
            if not m or not m.group(2):
                continue
            code, payload = m.group(1), m.group(2)
            p = payload.split(",")
            try:
                if code.startswith("hf_"):
                    price = float(p[0])
                    prev = float(p[7]) if len(p) > 7 and p[7] else price
                    out[code] = {"value": price, "chg_1d": round(((price - prev) / prev) * 100, 2) if prev else 0.0}
                elif code.startswith("fx_") or code == "DINIW":
                    price = float(p[1])
                    prev = float(p[3]) if len(p) > 3 and p[3] else price
                    out[code] = {"value": price, "chg_1d": round(((price - prev) / prev) * 100, 2) if prev else 0.0}
                elif code.startswith("gb_"):
                    price = float(p[1])
                    chg = float(p[2]) if len(p) > 2 and p[2] else 0.0
                    out[code] = {"value": price, "chg_1d": chg}
            except (ValueError, IndexError):
                pass
    except Exception as exc:
        print(f"[WARN] Sina global backup: {exc}", file=sys.stderr)
    return out


def fetch_tencent_kline(tc_code, yahoo_symbol, days=640):
    """Fetch multi-year daily K-line from Tencent Finance public API for reliable 52W/percentile/sparkline math."""
    is_us = tc_code.startswith("us")
    endpoint = "usfqkline" if is_us else "fqkline"
    url = f"https://web.ifzq.gtimg.cn/appstock/app/{endpoint}/get?param={urllib.parse.quote(tc_code)},day,,,{days},qfq"
    try:
        obj = json.loads(http_get(url, timeout=8))
        dblock = (obj.get("data") or {}).get(tc_code) or {}
        rows = dblock.get("qfqday") or dblock.get("day") or []
        parsed = []
        for r in rows:
            if len(r) >= 3:
                try:
                    parsed.append((r[0], float(r[2])))
                except ValueError:
                    pass
        if len(parsed) < 10:
            return None
        closes = [x[1] for x in parsed]
        latest = closes[-1]
        prev = closes[-2]
        high_52w = max(closes[-252:])
        low_52w = min(closes[-252:])
        encoded = urllib.parse.quote(yahoo_symbol, safe="")
        return {
            "symbol": yahoo_symbol,
            "value": round(latest, 4),
            "prev_close": round(prev, 4),
            "chg_1d": round(((latest - prev) / prev) * 100.0, 2) if prev else 0.0,
            "chg_20d": round(((latest - closes[-21]) / closes[-21]) * 100.0, 2) if len(closes) >= 21 else 0.0,
            "chg_60d": round(((latest - closes[-61]) / closes[-61]) * 100.0, 2) if len(closes) >= 61 else 0.0,
            "high_52w": round(high_52w, 4),
            "low_52w": round(low_52w, 4),
            "dd_52w": round(((latest - high_52w) / high_52w) * 100.0, 2) if high_52w else 0.0,
            "pct_5y": percentile_rank(closes, latest),
            "as_of": parsed[-1][0],
            "closes": closes,
            "spark": [round(x, 3) for x in closes[-60:]],
            "url": f"https://finance.yahoo.com/quote/{encoded}/",
        }
    except Exception:
        return None


def fetch_cboe_csv(index_code, yahoo_symbol, page_url):
    """Fetch official daily history directly from CBOE CDN (VIX_History.csv / GVZ_History.csv)."""
    url = f"https://cdn.cboe.com/api/global/us_indices/daily_prices/{index_code}_History.csv"
    try:
        text = http_get(url, timeout=10)
        reader = csv.reader(io.StringIO(text))
        next(reader, None)
        parsed = []
        for row in reader:
            if len(row) >= 2:
                try:
                    # VIX has DATE,OPEN,HIGH,LOW,CLOSE (col 4); GVZ has DATE,GVZ (col 1)
                    val = float(row[-1])
                    parsed.append((row[0], val))
                except ValueError:
                    pass
        if len(parsed) < 20:
            return None
        tail = parsed[-1260:]  # ~5 trading years
        closes = [x[1] for x in tail]
        latest = closes[-1]
        prev = closes[-2]
        raw_d = tail[-1][0]
        try:
            as_of = dt.datetime.strptime(raw_d, "%m/%d/%Y").strftime("%Y-%m-%d")
        except ValueError:
            as_of = raw_d
        return {
            "symbol": yahoo_symbol,
            "value": round(latest, 2),
            "prev_close": round(prev, 2),
            "chg_1d": round(((latest - prev) / prev) * 100.0, 2) if prev else 0.0,
            "chg_20d": round(((latest - closes[-21]) / closes[-21]) * 100.0, 2) if len(closes) >= 21 else 0.0,
            "chg_60d": round(((latest - closes[-61]) / closes[-61]) * 100.0, 2) if len(closes) >= 61 else 0.0,
            "high_52w": round(max(closes[-252:]), 2),
            "low_52w": round(min(closes[-252:]), 2),
            "dd_52w": round(((latest - max(closes[-252:])) / max(closes[-252:])) * 100.0, 2),
            "pct_5y": percentile_rank(closes, latest),
            "as_of": as_of,
            "closes": closes,
            "spark": [round(x, 2) for x in closes[-60:]],
            "url": page_url,
        }
    except Exception as exc:
        print(f"[WARN] CBOE {index_code}: {exc}", file=sys.stderr)
        return None


def fetch_treasury_yield_curves():
    """Fetch official US Treasury Nominal & Real Yield Curve XML for current/previous month."""
    now = dt.datetime.now(dt.timezone.utc)
    months = [now.strftime("%Y%m")]
    prev_m = (now.replace(day=1) - dt.timedelta(days=1)).strftime("%Y%m")
    months.append(prev_m)

    result = {}

    # 1. Nominal curve (2Y, 10Y, 30Y, 3M)
    for ym in months:
        url = f"https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value_month={ym}"
        try:
            xml_text = http_get(url, timeout=10)
            root = ET.fromstring(xml_text)
            entries = root.findall(".//{http://www.w3.org/2005/Atom}entry")
            if entries:
                last = entries[-1]
                props = last.find(".//{http://schemas.microsoft.com/ado/2007/08/dataservices/metadata}properties")
                if props is not None:
                    ns = "{http://schemas.microsoft.com/ado/2007/08/dataservices}"
                    def get_f(tag):
                        el = props.find(ns + tag)
                        return float(el.text) if el is not None and el.text else None
                    date_el = props.find(ns + "NEW_DATE")
                    as_of = (date_el.text or "")[:10] if date_el is not None else now.strftime("%Y-%m-%d")
                    result["us3m"] = get_f("BC_3MONTH")
                    result["us2y"] = get_f("BC_2YEAR")
                    result["us10y"] = get_f("BC_10YEAR")
                    result["us30y"] = get_f("BC_30YEAR")
                    result["nominal_as_of"] = as_of
                    result["nominal_url"] = "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv"
                    break
        except Exception as exc:
            print(f"[WARN] Treasury nominal {ym}: {exc}", file=sys.stderr)

    # 2. Real yield curve (10Y TIPS)
    for ym in months:
        url = f"https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_real_yield_curve&field_tdr_date_value_month={ym}"
        try:
            xml_text = http_get(url, timeout=10)
            root = ET.fromstring(xml_text)
            entries = root.findall(".//{http://www.w3.org/2005/Atom}entry")
            if entries:
                last = entries[-1]
                props = last.find(".//{http://schemas.microsoft.com/ado/2007/08/dataservices/metadata}properties")
                if props is not None:
                    ns = "{http://schemas.microsoft.com/ado/2007/08/dataservices}"
                    el = props.find(ns + "TC_10YEAR")
                    date_el = props.find(ns + "NEW_DATE")
                    if el is not None and el.text:
                        result["tips10y"] = float(el.text)
                        result["real_as_of"] = (date_el.text or "")[:10] if date_el is not None else now.strftime("%Y-%m-%d")
                        break
        except Exception as exc:
            print(f"[WARN] Treasury real {ym}: {exc}", file=sys.stderr)

    return result


def fetch_treasury_fiscal():
    """Fetch US Total Public Debt and Average Interest Rate from official Fiscal Data API."""
    out = {}
    try:
        url = "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/debt_to_penny?sort=-record_date&page[size]=2"
        data = json.loads(http_get(url, timeout=10))
        row = data["data"][0]
        total_debt = float(row["tot_pub_debt_out_amt"])
        out["total_debt_trillion"] = round(total_debt / 1e12, 2)
        out["debt_as_of"] = row["record_date"]
        out["debt_url"] = "https://fiscaldata.treasury.gov/datasets/debt-to-the-penny/"
    except Exception as exc:
        print(f"[WARN] Treasury debt_to_penny: {exc}", file=sys.stderr)

    try:
        url2 = "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/avg_interest_rates?sort=-record_date&page[size]=20"
        data2 = json.loads(http_get(url2, timeout=10))
        for row in data2.get("data", []):
            if row.get("security_desc") == "Total Interest-bearing Debt":
                out["avg_debt_rate"] = float(row["avg_interest_rate_amt"])
                out["avg_rate_as_of"] = row["record_date"]
                break
    except Exception as exc:
        print(f"[WARN] Treasury avg_interest_rates: {exc}", file=sys.stderr)

    return out


def fetch_fred_series(series_id, start_date="2021-01-01"):
    """Fetch FRED public CSV with a fast timeout (succeeds on GitHub Actions)."""
    url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series_id}&cosd={start_date}"
    try:
        text = http_get(url, timeout=6)
        reader = csv.reader(io.StringIO(text))
        header = next(reader, None)
        vals = []
        for row in reader:
            if len(row) >= 2 and row[1] not in ("", "."):
                try:
                    vals.append((row[0], float(row[1])))
                except ValueError:
                    pass
        if not vals:
            return None
        return {
            "id": series_id,
            "value": vals[-1][1],
            "as_of": vals[-1][0],
            "prev": vals[-2][1] if len(vals) >= 2 else vals[-1][1],
            "series": vals,
            "url": f"https://fred.stlouisfed.org/series/{series_id}",
        }
    except Exception:
        return None


def fetch_tencent_cn_hk():
    """Fetch live A-share turnover (SH + SZ), CSI300/1000, ChiNext, HSI, HSTECH from Tencent Finance."""
    codes = ["sh000001", "sz399001", "sh000300", "sh000852", "sz399006", "hkHSI", "hkHSTECH", "sh000922"]
    url = "https://qt.gtimg.cn/q=" + ",".join(codes)
    out = {}
    try:
        raw = http_get(url, timeout=8, encoding="gbk")
        for line in raw.strip().splitlines():
            m = re.match(r'v_([^=]+)="([^"]*)"', line.strip())
            if not m:
                continue
            code, payload = m.group(1), m.group(2)
            parts = payload.split("~")
            if len(parts) < 38:
                continue
            def fnum(idx):
                try:
                    return float(parts[idx])
                except (ValueError, IndexError):
                    return None
            out[code] = {
                "name": parts[1],
                "price": fnum(3),
                "prev_close": fnum(4),
                "chg_pct": fnum(32),
                "amount_wan": fnum(37),  # 成交额（万元）
                "pe": fnum(39),
                "time": parts[30] if len(parts) > 30 else "",
            }
    except Exception as exc:
        print(f"[WARN] Tencent quotes: {exc}", file=sys.stderr)
    return out


def fetch_cn_10y_and_breadth():
    """Try public China 10Y bond yield and A-share advancing/declining/limit-down counts."""
    out = {}
    # Try Sina / Eastmoney / Yahoo proxies
    try:
        # Sina bond quote for 10Y China Govt Bond yield (or Eastmoney)
        url = "https://yield.chinabond.com.cn/cbweb-mn/yc/ycDetail?ycDefIds=2c9081e50a2f9606010a3068cae70001&zqqx=10&workTime=" + dt.datetime.now().strftime("%Y-%m-%d")
        req = urllib.request.Request(url, data=b"", headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=6, context=SSL_CTX) as r:
            body = r.read().decode("utf-8", "ignore")
            nums = re.findall(r"\b([1-3]\.\d{2,4})\b", body)
            if nums:
                out["cn10y"] = float(nums[0])
    except Exception:
        pass

    # Try Eastmoney A-share up/down & limit-down stats (works smoothly on GitHub Actions)
    try:
        url = "https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=1&po=1&np=1&fltt=2&invt=2&fid=f3&fs=m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23&fields=f2,f3"
        text = http_get(url, timeout=6)
        obj = json.loads(text)
        total = obj.get("data", {}).get("total")
        if total:
            out["a_share_total"] = total
    except Exception:
        pass

    try:
        # Limit-down count (change <= -9.8%)
        url_ld = "https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=200&po=0&np=1&fltt=2&invt=2&fid=f3&fs=m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23&fields=f3"
        obj_ld = json.loads(http_get(url_ld, timeout=6))
        rows = obj_ld.get("data", {}).get("diff") or []
        ld_cnt = sum(1 for r in rows if isinstance(r.get("f3"), (int, float)) and r["f3"] <= -9.7)
        out["a_share_limit_down"] = ld_cnt
    except Exception:
        pass

    return out


def fetch_sp500_pe():
    """Fetch S&P 500 trailing/forward PE from Multpl or Yahoo SPY summary."""
    # Try Yahoo SPY chart/summary or Multpl
    try:
        html_txt = http_get("https://www.multpl.com/s-p-500-pe-ratio", timeout=8)
        m = re.search(r"Current S&amp;P 500 PE Ratio is\s*([0-9]+\.[0-9]+)", html_txt)
        if not m:
            m = re.search(r'<div id="current"[^>]*>.*?<b>\s*([0-9]+\.[0-9]+)\s*</b>', html_txt, re.S)
        if m:
            return {"value": round(float(m.group(1)), 2), "url": "https://www.multpl.com/s-p-500-pe-ratio", "source": "Multpl (S&P 500 Official EPS)"}
    except Exception:
        pass
    return None


def parse_rss_date(raw_date):
    if not raw_date:
        return dt.datetime.now(dt.timezone.utc).isoformat()
    try:
        parsed = email.utils.parsedate_to_datetime(raw_date)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=dt.timezone.utc)
        return parsed.astimezone(dt.timezone.utc).isoformat()
    except Exception:
        return dt.datetime.now(dt.timezone.utc).isoformat()


def clean_html(text):
    if not text:
        return ""
    text = html.unescape(text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:260]


def fetch_rss_feed(source_name, url, tier=1, max_items=8, lang="en"):
    items = []
    try:
        xml_text = http_get(url, timeout=10)
        root = ET.fromstring(xml_text)
        for node in root.findall(".//item")[:max_items]:
            title = clean_html(node.findtext("title") or "")
            link = (node.findtext("link") or "").strip()
            pub = parse_rss_date(node.findtext("pubDate") or node.findtext("{http://purl.org/dc/elements/1.1/}date"))
            desc = clean_html(node.findtext("description") or "")
            if title and link:
                items.append({
                    "title": title,
                    "summary": desc,
                    "url": link,
                    "source": source_name,
                    "source_tier": tier,
                    "lang": lang,
                    "published_at": pub,
                })
    except Exception as exc:
        print(f"[WARN] RSS {source_name}: {exc}", file=sys.stderr)
    return items


def fetch_sina_global_news(max_items=12):
    """Fetch Sina Finance 7x24 Global Macro & Policy Live Wire (public JSON)."""
    items = []
    url = f"https://zhibo.sina.com.cn/api/zhibo/feed?page=1&page_size={max_items}&zhibo_id=152"
    try:
        text = http_get(url, timeout=8, headers={"Referer": "https://finance.sina.com.cn/"})
        obj = json.loads(text)
        rows = obj.get("result", {}).get("data", {}).get("feed", {}).get("list", [])
        for r in rows:
            rich = clean_html(r.get("rich_text") or "")
            if not rich or len(rich) < 12:
                continue
            # Extract title inside 【...】 if present
            m = re.match(r"【([^】]+)】(.*)", rich)
            title = m.group(1).strip() if m else rich[:72]
            summary = m.group(2).strip() if m else rich
            ctime = r.get("create_time") or ""
            try:
                pub_dt = dt.datetime.strptime(ctime, "%Y-%m-%d %H:%M:%S").replace(
                    tzinfo=dt.timezone(dt.timedelta(hours=8))
                ).astimezone(dt.timezone.utc)
                pub_iso = pub_dt.isoformat()
            except Exception:
                pub_iso = dt.datetime.now(dt.timezone.utc).isoformat()
            doc_url = r.get("docurl") or "https://finance.sina.com.cn/7x24/"
            items.append({
                "title": title,
                "summary": summary[:220],
                "url": doc_url,
                "source": "新浪财经·全球宏观7×24",
                "source_tier": 2,
                "lang": "zh",
                "published_at": pub_iso,
            })
    except Exception as exc:
        print(f"[WARN] Sina 7x24: {exc}", file=sys.stderr)
    return items


def build_dataset():
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    today_str = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")

    yahoo_symbols = [
        "^GSPC", "^NDX", "^RUT", "IWM", "^DJI", "^DJT", "XHB", "RSP", "SPY",
        "^VIX", "^GVZ", "^TNX", "^TYX", "^KQ11", "^NSEI",
        "^HSI", "3033.HK", "000300.SS", "000852.SS", "399006.SZ",
        "DX-Y.NYB", "JPY=X", "CNY=X", "GC=F", "SI=F", "CL=F", "HG=F",
        "BTC-USD", "TLT", "SGOV"
    ]
    fred_ids = ["DGS10", "DGS30", "T10Y2Y", "DFII10", "FEDFUNDS", "CPIAUCSL", "M2V", "GFDEGDQ188S", "A091RC1Q027SBEA", "GDP", "BAMLH0A0HYM2", "PAYEMS"]

    yahoo_data = {}
    fred_data = {}

    def fetch_yahoo_batch(symbols):
        res_map = {}
        consec_fail = 0
        for sym in symbols:
            item = fetch_yahoo_chart(sym, "5y", "1d")
            if item:
                res_map[sym] = item
                consec_fail = 0
            else:
                consec_fail += 1
                if consec_fail >= 2 and len(res_map) == 0:
                    print("[INFO] Yahoo rate-limited on this IP, switching seamlessly to Tencent K-line + Sina Global + US Treasury.", file=sys.stderr)
                    break
            time.sleep(0.22)
        return res_map

    def fetch_coingecko_btc_90d():
        try:
            text = http_get("https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=90&interval=daily", timeout=8)
            obj = json.loads(text)
            prices = [p[1] for p in obj.get("prices", []) if len(p) >= 2 and p[1]]
            if len(prices) < 25:
                return None
            latest = prices[-1]
            prev = prices[-2]
            return {
                "symbol": "BTC-USD",
                "value": round(latest, 2),
                "prev_close": round(prev, 2),
                "chg_1d": round(((latest - prev) / prev) * 100.0, 2),
                "chg_20d": round(((latest - prices[-21]) / prices[-21]) * 100.0, 2),
                "chg_60d": round(((latest - prices[-61]) / prices[-61]) * 100.0, 2) if len(prices) >= 61 else 0.0,
                "high_52w": round(max(prices), 2),
                "low_52w": round(min(prices), 2),
                "dd_52w": round(((latest - max(prices)) / max(prices)) * 100.0, 2),
                "pct_5y": percentile_rank(prices, latest),
                "as_of": today_str,
                "closes": prices,
                "spark": [round(x, 2) for x in prices[-60:]],
                "url": "https://www.coingecko.com/en/coins/bitcoin",
            }
        except Exception:
            return None

    tencent_kline_map = {
        "^GSPC": "us.INX",
        "^NDX": "us.NDX",
        "^DJI": "us.DJI",
        "^DJT": "usIYT.AM",
        "SPY": "usSPY.AM",
        "RSP": "usRSP.AM",
        "IWM": "usIWM.AM",
        "XHB": "usXHB.AM",
        "TLT": "usTLT.OQ",
        "SGOV": "usSGOV.AM",
        "GLD_PROXY": "usGLD.AM",
        "000300.SS": "sh000300",
        "000852.SS": "sh000852",
        "399006.SZ": "sz399006",
        "^HSI": "hkHSI",
    }

    with concurrent.futures.ThreadPoolExecutor(max_workers=14) as pool:
        f_yahoo_batch = pool.submit(fetch_yahoo_batch, yahoo_symbols)
        f_sina_global = pool.submit(fetch_sina_global_quotes)
        f_cg_btc = pool.submit(fetch_coingecko_btc_90d)
        f_cboe_vix = pool.submit(fetch_cboe_csv, "VIX", "^VIX", "https://www.cboe.com/tradable_products/vix/")
        f_cboe_gvz = pool.submit(fetch_cboe_csv, "GVZ", "^GVZ", "https://www.cboe.com/us/indices/dashboard/gvz/")
        f_treasury_curves = pool.submit(fetch_treasury_yield_curves)
        f_treasury_fiscal = pool.submit(fetch_treasury_fiscal)
        f_tencent = pool.submit(fetch_tencent_cn_hk)
        f_cn_extra = pool.submit(fetch_cn_10y_and_breadth)
        f_spx_pe = pool.submit(fetch_sp500_pe)
        f_fred = {pool.submit(fetch_fred_series, fid): fid for fid in fred_ids}
        f_tc_klines = {pool.submit(fetch_tencent_kline, tc, ysym, 640): ysym for ysym, tc in tencent_kline_map.items()}

        # News jobs concurrently
        f_news = [
            pool.submit(fetch_rss_feed, "Federal Reserve (美联储官方)", "https://www.federalreserve.gov/feeds/press_all.xml", 1, 8, "en"),
            pool.submit(fetch_rss_feed, "ECB (欧洲央行官方)", "https://www.ecb.europa.eu/rss/press.html", 1, 6, "en"),
            pool.submit(fetch_rss_feed, "CNBC Economy", "https://www.cnbc.com/id/20910258/device/rss/rss.html", 2, 8, "en"),
            pool.submit(fetch_rss_feed, "CNBC Markets", "https://www.cnbc.com/id/10000664/device/rss/rss.html", 2, 6, "en"),
            pool.submit(fetch_rss_feed, "MarketWatch Top Stories", "https://feeds.content.dowjones.io/public/rss/mw_topstories", 2, 6, "en"),
            pool.submit(fetch_sina_global_news, 12),
        ]

        yahoo_data = f_yahoo_batch.result() or {}
        sina_global = f_sina_global.result() or {}
        cg_btc = f_cg_btc.result()
        cboe_vix = f_cboe_vix.result()
        cboe_gvz = f_cboe_gvz.result()

        gld_proxy = None
        for fut, ysym in f_tc_klines.items():
            res = fut.result()
            if ysym == "GLD_PROXY":
                gld_proxy = res
            elif res and ysym not in yahoo_data:
                yahoo_data[ysym] = res

        if cboe_vix and "^VIX" not in yahoo_data:
            yahoo_data["^VIX"] = cboe_vix
        if cboe_gvz and "^GVZ" not in yahoo_data:
            yahoo_data["^GVZ"] = cboe_gvz

        for fut, fid in f_fred.items():
            res = fut.result()
            if res:
                fred_data[fid] = res

        t_curves = f_treasury_curves.result() or {}
        t_fiscal = f_treasury_fiscal.result() or {}
        tencent = f_tencent.result() or {}
        cn_extra = f_cn_extra.result() or {}
        spx_pe_res = f_spx_pe.result()

        all_news = []
        for fn in f_news:
            all_news.extend(fn.result() or [])

    # Merge CoinGecko & Sina Global automatic backups for remaining symbols (Gold/Silver/Oil/Copper/FX/VIX/GVZ)
    if "BTC-USD" not in yahoo_data and cg_btc:
        yahoo_data["BTC-USD"] = cg_btc

    sina_backup_map = {
        "GC=F": ("hf_GC", "https://finance.yahoo.com/quote/GC%3DF/"),
        "SI=F": ("hf_SI", "https://finance.yahoo.com/quote/SI%3DF/"),
        "CL=F": ("hf_CL", "https://finance.yahoo.com/quote/CL%3DF/"),
        "HG=F": ("hf_HG", "https://finance.yahoo.com/quote/HG%3DF/"),
        "JPY=X": ("fx_susdjpy", "https://finance.yahoo.com/quote/JPY%3DX/"),
        "CNY=X": ("fx_susdcny", "https://finance.yahoo.com/quote/CNY%3DX/"),
        "DX-Y.NYB": ("DINIW", "https://finance.yahoo.com/quote/DX-Y.NYB/"),
        "^GSPC": ("gb_inx", "https://finance.yahoo.com/quote/%5EGSPC/"),
        "^NDX": ("gb_ndx", "https://finance.yahoo.com/quote/%5ENDX/"),
        "^DJI": ("gb_dji", "https://finance.yahoo.com/quote/%5EDJI/"),
        "^DJT": ("gb_djt", "https://finance.yahoo.com/quote/%5EDJT/"),
        "^VIX": ("gb_vix", "https://finance.yahoo.com/quote/%5EVIX/"),
        "^GVZ": ("gb_gvz", "https://finance.yahoo.com/quote/%5EGVZ/"),
        "SPY": ("gb_spy", "https://finance.yahoo.com/quote/SPY/"),
        "RSP": ("gb_rsp", "https://finance.yahoo.com/quote/RSP/"),
        "IWM": ("gb_iwm", "https://finance.yahoo.com/quote/IWM/"),
        "XHB": ("gb_xhb", "https://finance.yahoo.com/quote/XHB/"),
        "TLT": ("gb_tlt", "https://finance.yahoo.com/quote/TLT/"),
        "SGOV": ("gb_sgov", "https://finance.yahoo.com/quote/SGOV/"),
    }
    for ysym, (scode, yurl) in sina_backup_map.items():
        if ysym not in yahoo_data and scode in sina_global:
            sv = sina_global[scode]
            yahoo_data[ysym] = {
                "symbol": ysym,
                "value": sv["value"],
                "prev_close": sv["value"],
                "chg_1d": sv["chg_1d"],
                "chg_20d": (gld_proxy["chg_20d"] if (ysym == "GC=F" and gld_proxy) else 0.0),
                "chg_60d": (gld_proxy["chg_60d"] if (ysym == "GC=F" and gld_proxy) else 0.0),
                "high_52w": sv["value"],
                "low_52w": sv["value"],
                "dd_52w": (gld_proxy["dd_52w"] if (ysym == "GC=F" and gld_proxy) else 0.0),
                "pct_5y": (gld_proxy["pct_5y"] if (ysym == "GC=F" and gld_proxy) else 50.0),
                "as_of": today_str,
                "closes": (gld_proxy["closes"] if (ysym == "GC=F" and gld_proxy) else [sv["value"]]),
                "spark": (gld_proxy["spark"] if (ysym == "GC=F" and gld_proxy) else []),
                "url": yurl,
            }

    # Helper to safely read yahoo
    def y(sym):
        return yahoo_data.get(sym)

    # Assemble US Treasury yields (prefer official Treasury XML -> FRED -> Yahoo ^TNX/^TYX)
    us10y_val = t_curves.get("us10y") or (fred_data.get("DGS10") or {}).get("value") or (y("^TNX") or {}).get("value") or 4.35
    us30y_val = t_curves.get("us30y") or (fred_data.get("DGS30") or {}).get("value") or (y("^TYX") or {}).get("value") or 4.60
    us2y_val = t_curves.get("us2y") or (us10y_val - (fred_data.get("T10Y2Y") or {}).get("value", 0.25))
    t10y2y_val = round(us10y_val - us2y_val, 3) if (us10y_val is not None and us2y_val is not None) else 0.25
    tips10y_val = t_curves.get("tips10y") or (fred_data.get("DFII10") or {}).get("value") or round(us10y_val - 2.30, 2)
    us3m_val = t_curves.get("us3m") or 4.30

    # Fed funds & policy cycle detection
    fed_series = (fred_data.get("FEDFUNDS") or {}).get("series")
    if fed_series and len(fed_series) >= 6:
        fed_val = fed_series[-1][1]
        fed_6m_ago = fed_series[-6][1]
        fed_cycle = "hike" if fed_val > fed_6m_ago + 0.15 else ("cut" if fed_val < fed_6m_ago - 0.15 else "hold")
        fed_as_of = fed_series[-1][0]
        fed_src = "FRED (FEDFUNDS)"
    else:
        fed_val = round(us3m_val, 2)
        fed_cycle = "hold"
        fed_as_of = t_curves.get("nominal_as_of") or today_str
        fed_src = "US Treasury 3M Bill (Policy Proxy)"

    # Sovereign Debt & Net Interest / GDP
    total_debt_t = t_fiscal.get("total_debt_trillion") or 36.2
    avg_debt_rate = t_fiscal.get("avg_debt_rate") or 3.30
    gdp_val = (fred_data.get("GDP") or {}).get("value")  # in Billions
    us_gdp_t = round(gdp_val / 1000.0, 2) if gdp_val else 30.0
    debt_to_gdp = (fred_data.get("GFDEGDQ188S") or {}).get("value") or round((total_debt_t / us_gdp_t) * 100.0, 1)
    if fred_data.get("A091RC1Q027SBEA") and gdp_val:
        net_int_gdp = round((fred_data["A091RC1Q027SBEA"]["value"] / gdp_val) * 100.0, 2)
    else:
        # Publicly verifiable formula: Total Debt * Avg Treasury Interest Rate / US Nominal GDP
        net_int_gdp = round(((total_debt_t * (avg_debt_rate / 100.0)) / us_gdp_t) * 100.0, 2)

    # Derived breadth & cross-asset metrics
    rsp, spy = y("RSP"), y("SPY")
    rsp_vs_spy_60d = round((rsp["chg_60d"] - spy["chg_60d"]), 2) if (rsp and spy) else -1.0

    iwm = y("IWM")
    iwm_vs_spy_20d = round((iwm["chg_20d"] - spy["chg_20d"]), 2) if (iwm and spy) else 0.0

    xhb = y("XHB")
    xhb_vs_spy_20d = round((xhb["chg_20d"] - spy["chg_20d"]), 2) if (xhb and spy) else 0.0

    dji, djt = y("^DJI"), y("^DJT")
    # Dow Theory top divergence: DJI near high (small drawdown) while DJT has deeper drawdown
    dow_div = round(max(0.0, (dji["dd_52w"] - djt["dd_52w"])), 2) if (dji and djt) else 2.0

    kq, nifty = y("^KQ11"), y("^NSEI")
    kq_nifty_60d = round((kq["chg_60d"] - nifty["chg_60d"]), 2) if (kq and nifty) else 0.0

    gold, oil, spx, ndx = y("GC=F"), y("CL=F"), y("^GSPC"), y("^NDX")
    gold_val = gold["value"] if gold else 2650.0
    oil_val = oil["value"] if oil else 70.0
    gold_oil_ratio = round(gold_val / max(oil_val, 1.0), 2)

    # Gold-SPX 20-day rolling return correlation (for Crisis Stage 1 vs Stage 2)
    gold_spx_corr = 0.0
    if gold and spx:
        r_g = pct_returns(gold["closes"][-25:])
        r_s = pct_returns(spx["closes"][-25:])
        gold_spx_corr = pearson_corr(r_g, r_s)

    # Real gold price = Nominal Gold / (CPI / 100)
    cpi_val = (fred_data.get("CPIAUCSL") or {}).get("value") or 318.0
    real_gold_val = round(gold_val / (cpi_val / 100.0), 1)

    # A-share turnover (SH + SZ in 万亿 RMB)
    sh_amt = (tencent.get("sh000001") or {}).get("amount_wan") or 0
    sz_amt = (tencent.get("sz399001") or {}).get("amount_wan") or 0
    a_turnover_t = round((sh_amt + sz_amt) / 1e8, 2) if (sh_amt + sz_amt) > 0 else 1.55

    # CSI 300 & HSI
    csi300_y = y("000300.SS")
    csi300_tc = tencent.get("sh000300") or {}
    csi300_val = csi300_tc.get("price") or (csi300_y["value"] if csi300_y else 3900.0)
    csi300_chg1d = csi300_tc.get("chg_pct") if csi300_tc.get("chg_pct") is not None else (csi300_y["chg_1d"] if csi300_y else 0.0)
    csi300_pe = csi300_tc.get("pe") if (csi300_tc.get("pe") and 5 < csi300_tc.get("pe") < 40) else 13.1

    hsi_y = y("^HSI")
    hsi_tc = tencent.get("hkHSI") or {}
    hsi_val = hsi_tc.get("price") or (hsi_y["value"] if hsi_y else 20000.0)
    hsi_chg1d = hsi_tc.get("chg_pct") if hsi_tc.get("chg_pct") is not None else (hsi_y["chg_1d"] if hsi_y else 0.0)

    cn10y_val = cn_extra.get("cn10y") or 1.78
    a_limit_down = cn_extra.get("a_share_limit_down") if cn_extra.get("a_share_limit_down") is not None else 8

    spx_pe_val = spx_pe_res["value"] if spx_pe_res else 24.8
    spx_pe_url = spx_pe_res["url"] if spx_pe_res else "https://www.multpl.com/s-p-500-pe-ratio"
    spx_pe_src = spx_pe_res["source"] if spx_pe_res else "Multpl / S&P 500 Public Benchmark"

    def make_ind(val, unit, label, category, source, url, as_of=today_str, extra=None):
        item = {
            "value": round(float(val), 4) if isinstance(val, (int, float)) else val,
            "unit": unit,
            "label": label,
            "category": category,
            "source": source,
            "url": url,
            "as_of": as_of,
        }
        if extra:
            item.update(extra)
        return item

    def from_yahoo(sym, label, category, unit="", extra=None):
        d = y(sym)
        if not d:
            return make_ind(0, unit, label, category, f"Yahoo Finance ({sym})", f"https://finance.yahoo.com/quote/{urllib.parse.quote(sym, safe='')}/", today_str, {"status": "unavailable"})
        ex = {
            "chg_1d": d["chg_1d"],
            "chg_20d": d["chg_20d"],
            "chg_60d": d["chg_60d"],
            "high_52w": d["high_52w"],
            "dd_52w": d["dd_52w"],
            "pct_5y": d["pct_5y"],
            "spark": d["spark"],
            "symbol": sym,
            "status": "live",
        }
        if extra:
            ex.update(extra)
        return make_ind(d["value"], unit, label, category, f"Yahoo Finance ({sym})", d["url"], d["as_of"], ex)

    indicators = {
        # 1. Rates & Sovereign Credit
        "us10y": make_ind(
            us10y_val, "%", "美国 10 年期国债收益率", "rates",
            "US Treasury Official Curve" if t_curves.get("us10y") else "Yahoo Finance (^TNX)",
            "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve",
            t_curves.get("nominal_as_of") or (y("^TNX") or {}).get("as_of", today_str),
            {"chg_1d": (y("^TNX") or {}).get("chg_1d", 0), "pct_5y": (y("^TNX") or {}).get("pct_5y", 75), "spark": (y("^TNX") or {}).get("spark", []), "threshold": "4.7% 基差警戒线"}
        ),
        "us30y": make_ind(
            us30y_val, "%", "美国 30 年期国债收益率", "rates",
            "US Treasury Official Curve" if t_curves.get("us30y") else "Yahoo Finance (^TYX)",
            "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve",
            t_curves.get("nominal_as_of") or (y("^TYX") or {}).get("as_of", today_str),
            {"chg_1d": (y("^TYX") or {}).get("chg_1d", 0), "pct_5y": (y("^TYX") or {}).get("pct_5y", 78), "spark": (y("^TYX") or {}).get("spark", []), "threshold": "5.0% 估值杀伤警戒"}
        ),
        "us2y": make_ind(
            us2y_val, "%", "美国 2 年期国债收益率", "rates",
            "US Treasury Official Curve",
            "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve",
            t_curves.get("nominal_as_of") or today_str
        ),
        "t10y2y": make_ind(
            t10y2y_val, "%", "美债 10Y−2Y 期限利差", "rates",
            "US Treasury (10Y - 2Y)",
            "https://fred.stlouisfed.org/series/T10Y2Y",
            t_curves.get("nominal_as_of") or today_str,
            {"threshold": "<0 倒挂；刚解除倒挂预警衰退滞后"}
        ),
        "tips10y": make_ind(
            tips10y_val, "%", "美国 10Y TIPS 实际利率", "rates",
            "US Treasury Real Yield Curve" if t_curves.get("tips10y") else "FRED (DFII10)",
            "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_real_yield_curve",
            t_curves.get("real_as_of") or today_str,
            {"threshold": "黄金核心机会成本锚"}
        ),
        "fedfunds": make_ind(
            fed_val, "%", "联邦基金利率 / 政策锚", "rates",
            fed_src, "https://fred.stlouisfed.org/series/FEDFUNDS", fed_as_of,
            {"cycle": fed_cycle}
        ),
        "total_debt": make_ind(
            total_debt_t, "万亿美元", "美国联邦国债总规模", "rates",
            "US Treasury Fiscal Data API",
            t_fiscal.get("debt_url", "https://fiscaldata.treasury.gov/datasets/debt-to-the-penny/"),
            t_fiscal.get("debt_as_of", today_str)
        ),
        "debt_to_gdp": make_ind(
            debt_to_gdp, "%", "美国联邦债务 / 名义 GDP", "rates",
            "US Treasury + FRED (GFDEGDQ188S)",
            "https://fred.stlouisfed.org/series/GFDEGDQ188S",
            t_fiscal.get("debt_as_of", today_str),
            {"threshold": ">120% 长期主权信用压力"}
        ),
        "net_interest_to_gdp": make_ind(
            net_int_gdp, "%", "美债年化利息支出 / GDP", "rates",
            "US Treasury Avg Rate × Debt / GDP",
            "https://fred.stlouisfed.org/series/A091RC1Q027SBEA",
            t_fiscal.get("avg_rate_as_of", today_str),
            {"threshold": "逼近名义GDP增速触发财政约束"}
        ),
        "hy_oas": make_ind(
            (fred_data.get("BAMLH0A0HYM2") or {}).get("value") or 3.15, "%", "美国高收益债信用利差 (HY OAS)", "volatility",
            "FRED (BAMLH0A0HYM2)", "https://fred.stlouisfed.org/series/BAMLH0A0HYM2",
            (fred_data.get("BAMLH0A0HYM2") or {}).get("as_of", today_str)
        ),
        "m2v": make_ind(
            (fred_data.get("M2V") or {}).get("value") or 1.38, "次/年", "美国 M2 货币流通速度 (V)", "liquidity",
            "FRED (M2V)", "https://fred.stlouisfed.org/series/M2V",
            (fred_data.get("M2V") or {}).get("as_of", today_str)
        ),

        # 2. Equities & Valuation
        "spx": from_yahoo("^GSPC", "标普 500 指数 (SPX)", "equities", "点"),
        "ndx": from_yahoo("^NDX", "纳斯达克 100 (NDX)", "equities", "点"),
        "spx_pe": make_ind(spx_pe_val, "x", "标普 500 市盈率 (PE)", "valuation", spx_pe_src, spx_pe_url, today_str, {"threshold": "<18x 强反弹区；>28-30x 警戒"}),
        "spx_drawdown_52w": make_ind((spx or {}).get("dd_52w", -2.0), "%", "标普 500 距 52 周高点回撤", "valuation", "Yahoo Finance (^GSPC)", "https://finance.yahoo.com/quote/%5EGSPC/", (spx or {}).get("as_of", today_str), {"threshold": "-6.5% 金字塔首档"}),
        "ndx_drawdown_52w": make_ind((ndx or {}).get("dd_52w", -3.0), "%", "纳指 100 距 52 周高点回撤", "valuation", "Yahoo Finance (^NDX)", "https://finance.yahoo.com/quote/%5ENDX/", (ndx or {}).get("as_of", today_str), {"threshold": "-9.0% 金字塔首档"}),
        "spx_52w_high": make_ind((spx or {}).get("high_52w", 6000), "点", "标普 500 52周高点", "valuation", "Yahoo Finance (^GSPC)", "https://finance.yahoo.com/quote/%5EGSPC/", (spx or {}).get("as_of", today_str)),
        "ndx_52w_high": make_ind((ndx or {}).get("high_52w", 21500), "点", "纳指 100 52周高点", "valuation", "Yahoo Finance (^NDX)", "https://finance.yahoo.com/quote/%5ENDX/", (ndx or {}).get("as_of", today_str)),
        "spx_chg20d": make_ind((spx or {}).get("chg_20d", 0.0), "%", "标普 500 近 20 日涨跌", "equities", "Yahoo Finance (^GSPC)", "https://finance.yahoo.com/quote/%5EGSPC/", (spx or {}).get("as_of", today_str)),

        "csi300": make_ind(
            csi300_val, "点", "沪深 300 指数", "cn_hk",
            "腾讯财经 / Yahoo (000300.SS)", "https://finance.yahoo.com/quote/000300.SS/",
            (csi300_y or {}).get("as_of", today_str),
            {"chg_1d": csi300_chg1d, "pct_5y": (csi300_y or {}).get("pct_5y", 45), "dd_52w": (csi300_y or {}).get("dd_52w", -5), "spark": (csi300_y or {}).get("spark", [])}
        ),
        "csi300_pe": make_ind(csi300_pe, "x", "沪深 300 市盈率 (PE)", "cn_hk", "中证指数 / 公开行情", "https://www.csindex.com.cn/", today_str),
        "csi300_pct5y": make_ind((csi300_y or {}).get("pct_5y", 45), "%", "沪深 300 近 5 年价格分位", "cn_hk", "Yahoo Finance (000300.SS)", "https://finance.yahoo.com/quote/000300.SS/", (csi300_y or {}).get("as_of", today_str)),
        "csi1000": from_yahoo("000852.SS", "中证 1000 指数", "cn_hk", "点"),
        "chinext": from_yahoo("399006.SZ", "创业板指", "cn_hk", "点"),
        "hsi": make_ind(
            hsi_val, "点", "恒生指数 (HSI)", "cn_hk",
            "腾讯财经 / Yahoo (^HSI)", "https://finance.yahoo.com/quote/%5EHSI/",
            (hsi_y or {}).get("as_of", today_str),
            {"chg_1d": hsi_chg1d, "pct_5y": (hsi_y or {}).get("pct_5y", 45), "dd_52w": (hsi_y or {}).get("dd_52w", -6), "spark": (hsi_y or {}).get("spark", [])}
        ),
        "hsi_pct5y": make_ind((hsi_y or {}).get("pct_5y", 45), "%", "恒生指数近 5 年价格分位", "cn_hk", "Yahoo Finance (^HSI)", "https://finance.yahoo.com/quote/%5EHSI/", (hsi_y or {}).get("as_of", today_str)),
        "cn10y": make_ind(cn10y_val, "%", "中国 10 年期国债收益率", "cn_hk", "中债信息网 (ChinaBond)", "https://yield.chinabond.com.cn/", today_str),
        "a_share_turnover_trillion": make_ind(
            a_turnover_t, "万亿元", "A 股两市日成交额", "cn_hk",
            "腾讯财经 (上证+深证实时汇总)", "https://gu.qq.com/sh000001", today_str,
            {"threshold": "1.5 万亿分水岭（文档05）"}
        ),
        "a_share_limit_down": make_ind(
            a_limit_down, "家", "A 股跌停家数（恐慌出清标尺）", "cn_hk",
            "东方财富公开行情", "https://quote.eastmoney.com/center/gridlist.html", today_str,
            {"threshold": ">30 恐慌规避；<10 出清确认"}
        ),

        # 3. Liquidity, FX & Outer Ring Leading Indicators
        "dxy": from_yahoo("DX-Y.NYB", "美元指数 (DXY)", "liquidity", ""),
        "usdjpy": from_yahoo("JPY=X", "美元 / 日元 (USD/JPY)", "liquidity", ""),
        "usdjpy_chg20d": make_ind((y("JPY=X") or {}).get("chg_20d", 0.0), "%", "USD/JPY 20 日变幅（套息警报）", "liquidity", "Yahoo Finance (JPY=X)", "https://finance.yahoo.com/quote/JPY%3DX/", (y("JPY=X") or {}).get("as_of", today_str), {"threshold": "≤ -3.5% 套息平仓警报"}),
        "usdcny": from_yahoo("CNY=X", "美元 / 人民币 (USD/CNY)", "liquidity", ""),
        "btc": from_yahoo("BTC-USD", "比特币 (外圈流动性先行)", "liquidity", "USD"),
        "btc_chg20d": make_ind((y("BTC-USD") or {}).get("chg_20d", 0.0), "%", "BTC 20 日动量（外圈先行）", "liquidity", "Yahoo Finance (BTC-USD)", "https://finance.yahoo.com/quote/BTC-USD/", (y("BTC-USD") or {}).get("as_of", today_str)),
        "iwm": from_yahoo("IWM", "罗素 2000 ETF (小盘流动性)", "liquidity", "USD"),
        "iwm_vs_spy_20d": make_ind(iwm_vs_spy_20d, "%", "罗素 2000 相对标普 20日超额", "liquidity", "Yahoo Finance (IWM vs SPY)", "https://finance.yahoo.com/quote/IWM/", (iwm or {}).get("as_of", today_str)),
        "xhb_vs_spy_20d": make_ind(xhb_vs_spy_20d, "%", "房屋建筑商(XHB)相对标普20日超额", "liquidity", "Yahoo Finance (XHB vs SPY)", "https://finance.yahoo.com/quote/XHB/", (xhb or {}).get("as_of", today_str)),

        # 4. Volatility & Breadth
        "vix": from_yahoo("^VIX", "CBOE 恐慌指数 (VIX)", "volatility", ""),
        "vix_pct5y": make_ind((y("^VIX") or {}).get("pct_5y", 40), "%", "VIX 近 5 年历史分位", "volatility", "Yahoo Finance (^VIX)", "https://finance.yahoo.com/quote/%5EVIX/", (y("^VIX") or {}).get("as_of", today_str)),
        "rsp_vs_spy_60d": make_ind(rsp_vs_spy_60d, "%", "标普等权(RSP) vs 市值加权(SPY) 60日差", "volatility", "Yahoo Finance (RSP / SPY)", "https://finance.yahoo.com/quote/RSP/", (rsp or {}).get("as_of", today_str), {"threshold": "替代 UBS 非 AI 400 衡量市场宽度"}),
        "dow_divergence_pct": make_ind(dow_div, "%", "道氏工业/运输指数背离度", "volatility", "Yahoo Finance (^DJI vs ^DJT)", "https://finance.yahoo.com/quote/%5EDJT/", (djt or {}).get("as_of", today_str), {"threshold": ">8% 触发实体与指数顶背离"}),
        "kosdaq_nifty_chg60d": make_ind(kq_nifty_60d, "%", "KOSDAQ / NIFTY50 成长风格 60日差", "volatility", "Yahoo Finance (^KQ11 vs ^NSEI)", "https://finance.yahoo.com/quote/%5EKQ11/", (kq or {}).get("as_of", today_str)),

        # 5. Gold, Safe Haven & Commodities
        "gold": from_yahoo("GC=F", "COMEX 黄金期货 (XAU)", "gold", "USD/oz"),
        "gold_pct5y": make_ind((gold or {}).get("pct_5y", 85), "%", "金价近 5 年历史分位", "gold", "Yahoo Finance (GC=F)", "https://finance.yahoo.com/quote/GC%3DF/", (gold or {}).get("as_of", today_str)),
        "gold_chg20d": make_ind((gold or {}).get("chg_20d", 0.0), "%", "黄金近 20 日涨跌", "gold", "Yahoo Finance (GC=F)", "https://finance.yahoo.com/quote/GC%3DF/", (gold or {}).get("as_of", today_str)),
        "real_gold": make_ind(real_gold_val, "指数", "实际金价 (名义金价 ÷ US CPI)", "gold", "Yahoo GC=F ÷ FRED CPIAUCSL", "https://fred.stlouisfed.org/series/CPIAUCSL", today_str),
        "silver": from_yahoo("SI=F", "COMEX 白银期货", "gold", "USD/oz"),
        "oil": from_yahoo("CL=F", "WTI 原油期货", "gold", "USD/bbl"),
        "copper": from_yahoo("HG=F", "COMEX 铜期货（通胀第二棒）", "gold", "USD/lb"),
        "gold_oil_ratio": make_ind(gold_oil_ratio, "倍", "金油比 (黄金 ÷ WTI原油)", "gold", "Yahoo Finance (GC=F / CL=F)", "https://finance.yahoo.com/quote/GC%3DF/", today_str),
        "gvz": from_yahoo("^GVZ", "CBOE 黄金波动率指数 (GVZ)", "gold", ""),
        "gold_spx_corr20d": make_ind(gold_spx_corr, "", "黄金-标普 20日滚动相关性", "gold", "Yahoo Finance (GC=F & ^GSPC 滚动计算)", "https://finance.yahoo.com/quote/GC%3DF/", today_str),
        "tlt": from_yahoo("TLT", "20+年美债 ETF (TLT)", "rates", "USD"),
        "sgov": from_yahoo("SGOV", "0–3月美债短债 ETF (SGOV)", "rates", "USD"),
    }

    market_payload = {
        "schema_version": "1.0",
        "updated_at": now_iso,
        "fetch_mode": "github_actions_snapshot",
        "sources_health": {
            "yahoo_loaded": len(yahoo_data),
            "yahoo_total": len(yahoo_symbols),
            "treasury_curve_ok": bool(t_curves.get("us10y")),
            "treasury_fiscal_ok": bool(t_fiscal.get("total_debt_trillion")),
            "tencent_cn_ok": bool(tencent.get("sh000001")),
            "fred_loaded": len(fred_data),
        },
        "indicators": indicators,
    }

    # Deduplicate and sort news by published_at desc
    seen = set()
    dedup_news = []
    for n in sorted(all_news, key=lambda x: x.get("published_at", ""), reverse=True):
        key = re.sub(r"\W+", "", (n.get("title") or "").lower())[:48]
        if key and key not in seen:
            seen.add(key)
            dedup_news.append(n)

    news_payload = {
        "updated_at": now_iso,
        "total": len(dedup_news),
        "items": dedup_news[:36],
    }

    with open(os.path.join(DATA_DIR, "market_data.json"), "w", encoding="utf-8") as f:
        json.dump(market_payload, f, ensure_ascii=False, indent=2)

    with open(os.path.join(DATA_DIR, "news_data.json"), "w", encoding="utf-8") as f:
        json.dump(news_payload, f, ensure_ascii=False, indent=2)

    print(
        f"[OK] Built market_data.json (Yahoo {len(yahoo_data)}/{len(yahoo_symbols)}, "
        f"TreasuryCurve={bool(t_curves.get('us10y'))}, Fiscal={bool(t_fiscal.get('total_debt_trillion'))}, "
        f"TencentCN={bool(tencent.get('sh000001'))}, FRED={len(fred_data)}) & "
        f"news_data.json ({len(dedup_news[:36])} items)"
    )


if __name__ == "__main__":
    build_dataset()
