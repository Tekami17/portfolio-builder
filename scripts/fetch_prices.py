"""Daily market snapshot for the site: fund prices, FX rates, proxy volatility/correlation and stress windows.

Free data from Yahoo Finance's public chart endpoint, no API key. Standard library only.
Run:  python3 scripts/fetch_prices.py      → writes data/market.json
If a symbol fails, its previous value is kept so the site never loses a price.
"""
import datetime as dt
import json
import math
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "market.json"
UA = {"User-Agent": "Mozilla/5.0 (portfolio-builder snapshot)"}


def fund_symbols():
    """Read ticker → Yahoo symbol pairs from js/data.js so the list lives in one place."""
    src = (ROOT / "js" / "data.js").read_text()
    return dict(re.findall(r'^\s*(\w+):\s*\{\s*y:\s*"([^"]+)"', src, re.M))


PROXIES = ["SPY", "EFA", "EEM", "BIL", "AGG", "XLP", "XLV", "DBC", "GLD", "BTC-USD"]
FX = {"EUR": "EURUSD=X", "GBP": "GBPUSD=X", "UAH": "UAH=X", "PLN": "PLN=X"}
WINDOWS = [
    ("gfc", "2007-10-09", "2009-03-09"),
    ("covid", "2020-02-19", "2020-03-23"),
    ("bear2022", "2022-01-03", "2022-10-12"),
    ("cryptowinter", "2021-11-08", "2022-11-21"),
    ("carry2024", "2024-07-16", "2024-08-05"),
]


def chart(sym, rng="5d", interval="1d"):
    q = {"interval": interval, "events": "div"}
    if rng == "max":   # "max" silently switches to monthly bars; ask for daily bars from 2007 instead
        q.update(period1=1167609600, period2=int(time.time()))
    else:
        q["range"] = rng
    url = "https://query1.finance.yahoo.com/v8/finance/chart/" + urllib.parse.quote(sym) + "?" + urllib.parse.urlencode(q)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
                res = json.load(r)["chart"]["result"][0]
            break
        except Exception as e:  # noqa: BLE001
            if attempt == 3:
                raise
            print(f"retry {sym}: {e}", file=sys.stderr)
            time.sleep(3 * (attempt + 1))
    ts = res.get("timestamp") or []
    q = (res.get("indicators", {}).get("quote") or [{}])[0].get("close") or []
    adj = ((res.get("indicators", {}).get("adjclose") or [{}])[0].get("adjclose")) or q
    rows = [(dt.datetime.fromtimestamp(t, dt.timezone.utc).strftime("%Y-%m-%d"), c, a) for t, c, a in zip(ts, q, adj) if c and a]
    return res.get("meta", {}), rows


def at(rows, date, after=True):
    cand = [r for r in rows if (r[0] >= date if after else r[0] <= date)]
    if not cand:
        return None
    return (cand[0] if after else cand[-1])[2]


INZHUR_URL = "https://www.inzhur.reit/"
INZHUR_FUNDS = {21: "INZHUR-REIT", 13: "INZHUR-ENERGY", 48: "INZHUR-MILTECH"}   # asset ids on inzhur.reit


def devalue(raw):
    """Decode the flat 'devalue' JSON the Inzhur site embeds (values are indexes into one array)."""
    a = json.loads(raw)
    memo = {}

    def h(i):
        if not isinstance(i, int) or i < 0:
            return None
        if i in memo:
            return memo[i]
        v = a[i]
        if isinstance(v, list):
            if v and isinstance(v[0], str):
                if v[0] == "Map":
                    r = {}
                    memo[i] = r
                    for k in range(1, len(v), 2):
                        r[str(h(v[k]))] = h(v[k + 1])
                    return r
                return v[1] if v[0] == "Date" and len(v) > 1 else None
            r = []
            memo[i] = r
            r.extend(h(x) for x in v)
            return r
        if isinstance(v, dict):
            r = {}
            memo[i] = r
            for k, x in v.items():
                r[k] = h(x)
            return r
        return v
    return h(0)


def inzhur():
    """Public prices on inzhur.reit: the funds (REIT, Energy, MilTech) and the OVDP bonds it sells, with yields."""
    req = urllib.request.Request(INZHUR_URL, headers=UA)
    html = urllib.request.urlopen(req, timeout=30).read().decode("utf-8", "ignore")
    m = re.search(r'<script class="it-astro-state" type="application/json\+devalue">(.*?)</script>', html, re.S)
    state = devalue(m.group(1))
    assets = state.get("@inox-tools/request-nanostores:assets") or []
    funds, bonds = {}, []
    for x in assets:
        d = x.get("details") or {}
        p = d.get("prices") or {}
        if x.get("status") != "active" or not p.get("buyUAH"):
            continue
        if x.get("type") == "fund" and x.get("id") in INZHUR_FUNDS:
            funds[INZHUR_FUNDS[x["id"]]] = {"buy": p["buyUAH"], "sell": p.get("sellUAH"), "buyUSD": p.get("buyUSD"), "sellUSD": p.get("sellUSD")}
        elif x.get("type") == "bond" and d.get("isin"):
            rr = d.get("returnRates") or {}
            bonds.append({"isin": d["isin"], "mat": (d.get("maturityDate") or "")[:10], "buy": p["buyUAH"], "sell": p.get("sellUAH"),
                          "buyUSD": p.get("buyUSD"), "sellUSD": p.get("sellUSD"), "ytm": rr.get("buy")})
    bonds.sort(key=lambda b: b["mat"])
    return funds, bonds


def main():
    try:
        old = json.loads(OUT.read_text())
    except (OSError, ValueError):
        old = {}
    out = {"as_of": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"), "fx": dict(old.get("fx", {})),
           "prices": dict(old.get("prices", {})), "stats": old.get("stats", {}), "stress": old.get("stress", [])}

    usd_per = {"USD": 1.0}
    for cur, sym in FX.items():
        try:
            meta, _ = chart(sym)
            px = meta["regularMarketPrice"]
            out["fx"][cur] = round(1 / px, 6) if cur in ("EUR", "GBP") else round(px, 4)   # units of cur per 1 USD
        except Exception as e:  # noqa: BLE001
            print("fx fail", cur, e, file=sys.stderr)
    for cur, per_usd in out["fx"].items():
        usd_per[cur] = 1 / per_usd
    usd_per["GBp"] = usd_per.get("GBP", 1.27) / 100

    hist = dict(old.get("hist", {}))
    for t, sym in fund_symbols().items():
        try:
            meta, rows = chart(sym, "1y")
            cur = meta.get("currency", "USD")
            px = meta.get("regularMarketPrice") or rows[-1][1]
            usd = px * usd_per.get(cur, 1.0)
            y1 = rows[0][2] and rows[-1][2] / rows[0][2] - 1 if rows else None
            out["prices"][t] = {"px": round(px, 4), "cur": cur, "usd": round(usd, 4),
                                "ret1y": round(y1, 4) if y1 is not None else None, "date": rows[-1][0] if rows else None}
            # weekly closes (in USD) for 3 years: lets the site value holdings on past purchase dates
            _, wk = chart(sym, "3y", "1wk")
            hist[t] = [[d, round(c * usd_per.get(cur, 1.0), 4)] for d, c, _a in wk]
            print("ok", t, cur, px, file=sys.stderr)
        except Exception as e:  # noqa: BLE001
            print("price fail", t, e, file=sys.stderr)
        time.sleep(0.3)

    series = {}
    for s in PROXIES:
        try:
            _, series[s] = chart(s, "max", "1d")
        except Exception as e:  # noqa: BLE001
            print("proxy fail", s, e, file=sys.stderr)
        time.sleep(0.3)

    if series:
        stress = []
        for key, a, b in WINDOWS:
            shocks = {}
            for s, rows in series.items():
                p0, p1 = at(rows, a), at(rows, b, after=False)
                if p0 and p1 and rows[0][0] <= a:
                    shocks[s] = round(p1 / p0 - 1, 4)
            stress.append({"key": key, "period": f"{a} → {b}", "shocks": shocks})
        out["stress"] = stress

        # weekly returns over 3 years → volatility and correlations
        since = (dt.date.today() - dt.timedelta(days=3 * 365)).isoformat()
        base = series.get("SPY") or next(iter(series.values()))
        weeks = [r[0] for r in base if r[0] >= since][::5]
        rets = {}
        for s, rows in series.items():
            px = [at(rows, d, after=False) for d in weeks]
            rets[s] = [px[i] / px[i - 1] - 1 if px[i] and px[i - 1] else 0.0 for i in range(1, len(px))]
        n = min(len(v) for v in rets.values())
        if n > 20:
            mean = {s: sum(v[:n]) / n for s, v in rets.items()}
            sd = {s: math.sqrt(sum((x - mean[s]) ** 2 for x in v[:n]) / (n - 1)) for s, v in rets.items()}
            vol = {s: round(sd[s] * math.sqrt(52), 4) for s in rets}
            corr = {}
            ks = list(rets)
            for i, a in enumerate(ks):
                for b in ks[i + 1:]:
                    if sd[a] and sd[b]:
                        cov = sum((rets[a][k] - mean[a]) * (rets[b][k] - mean[b]) for k in range(n)) / (n - 1)
                        corr[f"{a}|{b}"] = round(cov / (sd[a] * sd[b]), 3)
            out["stats"] = {"vol": vol, "corr": corr, "weeks": n}

    out["hist"] = hist

    # Ukrainian assets from the Inzhur site (kept from the last run if the site is down)
    out["ua"] = old.get("ua", {})
    try:
        funds, bonds = inzhur()
        today = dt.date.today().isoformat()
        if funds or bonds:
            out["ua"] = {"as_of": today, "src": INZHUR_URL, "funds": funds, "ovdp": bonds}
        for t, f in funds.items():   # value holdings at the price Inzhur buys back at
            out["prices"][t] = {"px": f["sell"], "cur": "UAH", "usd": round(f["sellUSD"], 6), "date": today}
        for b in bonds:
            out["prices"][b["isin"]] = {"px": b["sell"], "cur": "UAH", "usd": round(b["sellUSD"], 4), "date": today}
    except Exception as e:  # noqa: BLE001
        print("inzhur fail", e, file=sys.stderr)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    print("wrote", OUT, len(out["prices"]), "prices", file=sys.stderr)


if __name__ == "__main__":
    main()
