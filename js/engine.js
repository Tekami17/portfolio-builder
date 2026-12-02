// Portfolio maths: risk profile, model portfolio, statistics, Monte Carlo, stress test, buy plan.
import { SLEEVES, SLEEVE, FUNDS, EXTRA, MODELS, CRYPTO_BY_LEVEL, CRYPTO_CAP, ASSUME, defaultCorr, BROKERS, HYPO, HIST_FALLBACK } from "./data.js";

export const THIS_YEAR = new Date().getFullYear();
export const INFLATION = 0.025;

// ---------- questionnaire ----------
export const RISK_QUESTIONS = ["q_drop", "q_range", "q_cushion", "q_experience", "q_priority", "q_twoyears"];
// Score of each answer option (index → points 1..5).
export const RISK_POINTS = {
  q_drop: [1, 2, 3, 4, 5],
  q_range: [1, 2, 3, 4, 5],
  q_cushion: [1, 2, 3, 4, 5],
  q_experience: [1, 2, 3, 4, 5],
  q_priority: [1, 2, 3, 4, 5],
  q_twoyears: [1, 2, 4, 5],
};

export function defaultAnswers() {
  return {
    hasGoal: true, goalAmount: 100000, goalYear: THIS_YEAR + 15, horizon: 15,
    capital: 1000, monthly: 300, currency: "USD", expReturn: 6,
    risk: {}, crypto: false, shareClass: "acc", broker: "freedom24",
    fees: { ...BROKERS.freedom24 }, minOrder: 100, levelOverride: null,
  };
}

export function horizonYears(a) {
  if (a.hasGoal) return Math.max(1, (a.goalYear || THIS_YEAR + 1) - THIS_YEAR);
  return Math.max(1, a.horizon || 10);
}

// Risk level from behavioural answers, then capped by horizon and safety cushion.
export function riskProfile(a) {
  const pts = RISK_QUESTIONS.map(q => a.risk?.[q] == null ? null : RISK_POINTS[q][a.risk[q]]).filter(x => x != null);
  const score = pts.length ? pts.reduce((s, x) => s + x, 0) / pts.length : 3;
  let level = Math.min(5, Math.max(1, Math.round(score)));
  const caps = [];
  const h = horizonYears(a);
  if (h < 3 && level > 2) { level = 2; caps.push("cap_short"); }
  else if (h < 5 && level > 3) { level = 3; caps.push("cap_mid"); }
  if (a.risk?.q_cushion === 0 && level > 2) { level = 2; caps.push("cap_cushion"); }
  const natural = level;
  if (a.levelOverride) level = a.levelOverride;
  return { score, level, natural, caps };
}

// ---------- portfolio construction ----------
export function buildPortfolio(a, level) {
  const base = { ...MODELS[level] };
  const sleeves = {};
  for (const s of SLEEVES) sleeves[s.key] = { on: false, w: 0, opt: 0 };
  if (a.currency === "EUR") sleeves.tbills.opt = 1;
  let cryptoW = a.crypto ? Math.min(CRYPTO_CAP, CRYPTO_BY_LEVEL[level]) : 0;
  if (cryptoW) {
    // take it proportionally from stocks
    const eq = ["us", "exus", "em"].filter(k => base[k]);
    const tot = eq.reduce((s, k) => s + base[k], 0);
    let left = cryptoW;
    eq.forEach((k, i) => {
      const cut = i === eq.length - 1 ? left : Math.round(cryptoW * base[k] / tot);
      base[k] -= cut; left -= cut;
    });
    base.crypto = cryptoW;
  }
  for (const [k, w] of Object.entries(base)) sleeves[k] = { ...sleeves[k], on: true, w };
  return { level, sleeves, edited: false };
}

// Keep only the n biggest parts of the target (parts the person already owns go first) and share the rest out
// among them in proportion. Crypto never grows past its own weight. n = 0 → no limit.
export function limitFunds(p, n, held = {}) {
  const on = SLEEVES.filter(s => p.sleeves[s.key]?.on && p.sleeves[s.key].w > 0);
  if (!n || on.length <= n) return p;
  const w = k => p.sleeves[k].w, owns = k => (held[k] || 0) > 0 ? 1 : 0;
  const keep = [...on].sort((a, b) => owns(b.key) - owns(a.key) || w(b.key) - w(a.key)).slice(0, n).map(s => s.key);
  for (const s of on) if (!keep.includes(s.key)) p.sleeves[s.key].on = false;
  // the kept parts add up to 100%: crypto keeps its weight, the others share the rest in proportion
  const grow = keep.filter(k => k !== "crypto"), base = grow.reduce((t, k) => t + w(k), 0) || 1;
  let left = 100 - (keep.includes("crypto") ? w("crypto") : 0);
  const room = left;
  grow.forEach((k, i) => { const nw = i === grow.length - 1 ? left : Math.round(room * w(k) / base); p.sleeves[k].w = nw; left -= nw; });
  p.edited = true;
  return p;
}

export function fundOf(sleeveKey, st, shareClass) {
  const opt = SLEEVE[sleeveKey].options[st.opt || 0] || SLEEVE[sleeveKey].options[0];
  if (!opt) return null;
  if (shareClass === "acc") return opt.acc || opt.dist;
  return opt.dist || opt.acc;
}

// Active sleeves with normalised weights (fractions summing to 1).
export function weights(p) {
  const act = SLEEVES.filter(s => p.sleeves[s.key]?.on && p.sleeves[s.key].w > 0);
  const tot = act.reduce((s, x) => s + p.sleeves[x.key].w, 0) || 1;
  return act.map(s => ({ key: s.key, sleeve: s, w: p.sleeves[s.key].w / tot, raw: p.sleeves[s.key].w }));
}
export function rawTotal(p) {
  return SLEEVES.reduce((s, x) => s + (p.sleeves[x.key]?.on ? p.sleeves[x.key].w : 0), 0);
}

// ---------- statistics ----------
function proxyVol(px, market) { return market?.stats?.vol?.[px] ?? ASSUME[px]?.vol ?? 0.15; }
const sleeveRet = s => s.ret ?? ASSUME[s.proxy]?.ret ?? 0.05;
const sleeveVol = (s, market) => s.vol ?? proxyVol(s.proxy, market) * (s.beta || 1);
function proxyCorr(a, b, market) {
  if (a === b) return 1;
  const c = market?.stats?.corr;
  return c?.[a + "|" + b] ?? c?.[b + "|" + a] ?? defaultCorr(a, b);
}

export function stats(p, shareClass, market) {
  const ws = weights(p);
  let ret = 0, varr = 0, ter = 0, wVolSum = 0;
  for (const x of ws) {
    const px = x.sleeve.proxy;
    const tk = fundOf(x.key, p.sleeves[x.key], shareClass), f = FUNDS[tk] || EXTRA[tk];
    ret += x.w * sleeveRet(x.sleeve);
    ter += x.w * (f?.ter ?? (x.sleeve.holdingOnly ? 0.1 : 0)) / 100;
    wVolSum += x.w * sleeveVol(x.sleeve, market);
  }
  for (const a of ws) for (const b of ws) {
    const c = a.key === b.key ? 1 : proxyCorr(a.sleeve.proxy, b.sleeve.proxy, market) * (a.sleeve.proxy === b.sleeve.proxy ? 0.9 : 1);
    varr += a.w * b.w * sleeveVol(a.sleeve, market) * sleeveVol(b.sleeve, market) * c;
  }
  const vol = Math.sqrt(Math.max(varr, 0));
  const hhi = ws.reduce((s, x) => s + x.w * x.w, 0);
  return {
    ret: ret - ter, gross: ret, ter, vol,
    divRatio: vol > 0 ? wVolSum / vol : 1,     // >1 means funds offset each other
    effN: hhi ? 1 / hhi : 0,                    // "effective number" of equal-sized holdings
    badYear: ret - ter - 1.65 * vol,            // roughly a 1-in-20 bad year
  };
}

export function exposures(p) {
  const ws = weights(p);
  const add = (o, k, v) => { o[k] = (o[k] || 0) + v; };
  const kinds = {}, regions = {}, currencies = {}, sectors = {};
  let eq = 0;
  for (const x of ws) {
    add(kinds, x.sleeve.kind, x.w);
    for (const [k, v] of Object.entries(x.sleeve.regions || {})) add(regions, k, x.w * v);
    let cur = x.sleeve.currencies || {};
    if (x.key === "tbills" && SLEEVE.tbills.options[p.sleeves.tbills.opt]?.eur) cur = { EUR: 1 };
    if (x.key === "exus" && SLEEVE.exus.options[p.sleeves.exus.opt]?.devOnly) cur = { EUR: .36, JPY: .21, GBP: .14, CHF: .08, CAD: .11, AUD: .07, Other: .03 };
    for (const [k, v] of Object.entries(cur)) add(currencies, k, x.w * v);
    if (x.sleeve.sectors) { eq += x.w; for (const [k, v] of Object.entries(x.sleeve.sectors)) add(sectors, k, x.w * v); }
  }
  return { kinds, regions, currencies, sectors, equity: eq };
}

// Plain-language warnings about concentration and balance.
export function warnings(p, a, st) {
  const ws = weights(p), ex = exposures(p), out = [];
  const h = horizonYears(a);
  const total = rawTotal(p);
  if (Math.abs(total - 100) > 0.5) out.push({ k: "w_total", v: { t: Math.round(total) } });
  for (const x of ws) if (x.w > 0.6) out.push({ k: "w_single", v: { s: x.key, p: pct(x.w) } });
  const crypto = ws.find(x => x.key === "crypto");
  if (crypto && crypto.w > CRYPTO_CAP / 100 + 1e-9) out.push({ k: "w_crypto", v: { p: pct(crypto.w) } });
  if (ex.equity > 0) {
    const us = ws.filter(x => (x.sleeve.regions?.us === 1) && x.sleeve.kind === "equity").reduce((s, x) => s + x.w, 0);
    if (us / ex.equity > 0.85) out.push({ k: "w_us", v: { p: pct(us / ex.equity) } });
    const topSector = Object.entries(ex.sectors).sort((x, y) => y[1] - x[1])[0];
    if (topSector && topSector[1] > 0.2) out.push({ k: "w_sector", v: { s: topSector[0], p: pct(topSector[1]) } });
  }
  const cash = (ex.kinds.cash || 0);
  if (cash > 0.4 && h >= 10) out.push({ k: "w_cash", v: { p: pct(cash) } });
  if ((ex.kinds.equity || 0) + (ex.kinds.crypto || 0) > 0.85 && h < 5) out.push({ k: "w_short", v: { y: h } });
  if (ws.length < 3) out.push({ k: "w_few", v: { n: ws.length } });
  if (st.divRatio < 1.1 && ws.length >= 3) out.push({ k: "w_corr", v: {} });
  return out;
}
const pct = x => Math.round(x * 100);

// ---------- goal maths ----------
export function futureValue(capital, monthly, r, years) {
  const m = Math.pow(1 + r, 1 / 12) - 1, n = Math.round(years * 12);
  if (Math.abs(m) < 1e-9) return capital + monthly * n;
  return capital * Math.pow(1 + m, n) + monthly * (Math.pow(1 + m, n) - 1) / m;
}
export function requiredReturn(capital, monthly, goal, years) {
  if (futureValue(capital, monthly, -0.5, years) >= goal) return -0.5;
  if (futureValue(capital, monthly, 0.6, years) < goal) return null;
  let lo = -0.5, hi = 0.6;
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; futureValue(capital, monthly, mid, years) >= goal ? hi = mid : lo = mid; }
  return hi;
}
export function requiredMonthly(capital, goal, r, years) {
  const m = Math.pow(1 + r, 1 / 12) - 1, n = Math.round(years * 12);
  const fvCap = capital * Math.pow(1 + m, n);
  const ann = Math.abs(m) < 1e-9 ? n : (Math.pow(1 + m, n) - 1) / m;
  return Math.max(0, (goal - fvCap) / ann);
}
export function yearsToGoal(capital, monthly, goal, r) {
  for (let y = 1; y <= 60; y++) if (futureValue(capital, monthly, r, y) >= goal) return y;
  return null;
}

// Expected return of each model level (for the reality check).
export function levelReturn(level, a, market) {
  const p = buildPortfolio({ ...a, crypto: false }, level);
  return stats(p, a.shareClass, market).ret;
}

// Reality check: compares the expected return and the goal with what the risk level can plausibly deliver.
export function realityCheck(a, p, market, toUSD) {
  const st = stats(p, a.shareClass, market);
  const out = { st, issues: [] };
  const exp = a.expReturn / 100;
  const maxRet = levelReturn(5, a, market);
  if (exp > maxRet + 0.02) out.issues.push({ k: "rc_unrealistic", v: { e: a.expReturn, m: (maxRet * 100).toFixed(1) } });
  else if (exp > st.ret + 0.01) {
    // which level would it take?
    let need = null;
    for (let l = p.level + 1; l <= 5; l++) if (levelReturn(l, a, market) + 0.01 >= exp) { need = l; break; }
    out.issues.push({ k: "rc_expect", v: { e: a.expReturn, r: (st.ret * 100).toFixed(1), need } });
  }
  if (a.hasGoal) {
    const years = horizonYears(a);
    const cap = toUSD(a.capital), mon = toUSD(a.monthly), goal = toUSD(a.goalAmount);
    const req = requiredReturn(cap, mon, goal, years);
    out.required = req;
    if (req === null || req > st.ret + 0.005) {
      out.issues.push({
        k: "rc_goal", v: {
          req: req === null ? null : (req * 100).toFixed(1), r: (st.ret * 100).toFixed(1),
          monthly: requiredMonthly(cap, goal, st.ret, years),
          year: (() => { const y = yearsToGoal(cap, mon, goal, st.ret); return y ? THIS_YEAR + y : null; })(),
          goal: futureValue(cap, mon, st.ret, years),
        },
      });
    }
  }
  return out;
}

// ---------- Monte Carlo ----------
function rng(seed) {
  let t = seed >>> 0;
  return () => { t += 0x6D2B79F5; let r = Math.imul(t ^ t >>> 15, 1 | t); r ^= r + Math.imul(r ^ r >>> 7, 61 | r); return ((r ^ r >>> 14) >>> 0) / 4294967296; };
}
export function monteCarlo({ capital, monthly, ret, vol, years, paths = 2000, real = false, seed = 42 }) {
  const n = Math.round(years * 12), rnd = rng(seed);
  const infl = real ? Math.log(1 + INFLATION) / 12 : 0;
  const mu = (Math.log(1 + ret) - vol * vol / 2) / 12 - infl, sd = vol / Math.sqrt(12);
  const byYear = Array.from({ length: years + 1 }, () => new Float64Array(paths));
  const minDD = new Float64Array(paths);
  for (let p = 0; p < paths; p++) {
    let v = capital, peak = v, dd = 0;
    byYear[0][p] = v;
    let spare = null;
    for (let m = 1; m <= n; m++) {
      let z;
      if (spare !== null) { z = spare; spare = null; }
      else { const u = Math.max(rnd(), 1e-12), w = rnd(); const r = Math.sqrt(-2 * Math.log(u)); z = r * Math.cos(2 * Math.PI * w); spare = r * Math.sin(2 * Math.PI * w); }
      v = v * Math.exp(mu + sd * z) + monthly * (real ? Math.exp(-infl * m) : 1);
      if (v > peak) peak = v; else dd = Math.min(dd, v / peak - 1);
      if (m % 12 === 0) byYear[m / 12][p] = v;
    }
    minDD[p] = dd;
  }
  const q = (arr, k) => { const s = Array.from(arr).sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(k * s.length))]; };
  const bands = byYear.map((arr, y) => ({ y, p10: q(arr, .1), p25: q(arr, .25), p50: q(arr, .5), p75: q(arr, .75), p90: q(arr, .9) }));
  const invested = y => capital + monthly * 12 * y;
  return { bands, invested, last: byYear[years], ddMedian: q(minDD, .5), ddBad: q(minDD, .1) };
}
export function probAtLeast(arr, x) { let c = 0; for (const v of arr) if (v >= x) c++; return c / arr.length; }

// ---------- stress test ----------
export function scenarios(market) {
  const hist = market?.stress?.length ? market.stress : HIST_FALLBACK;
  return [...hist.map(h => ({ ...h, kind: "hist" })), ...HYPO.map(h => ({ ...h, kind: "hypo" }))];
}
export function stressResult(p, sc) {
  const ws = weights(p);
  let total = 0; const parts = []; const assumed = [];
  for (const x of ws) {
    let sh = sc.shocks[x.sleeve.proxy];
    if (x.sleeve.blend && Object.keys(x.sleeve.blend).every(k => sc.shocks[k] != null)) sh = Object.entries(x.sleeve.blend).reduce((t, [k, v]) => t + v * sc.shocks[k], 0);
    if (sh == null) {
      if (sc.kind === "hypo") sh = 0;
      else if (x.key === "crypto") { sh = Math.max(-0.9, 2 * (sc.shocks.SPY ?? -0.3)); assumed.push(x.key); }
      else { sh = 0; assumed.push(x.key); }
    }
    sh *= (x.sleeve.beta || 1);
    total += x.w * sh;
    parts.push({ key: x.key, w: x.w, shock: sh, contrib: x.w * sh });
  }
  return { total, parts, assumed };
}

// ---------- buy plan ----------
export const noFee = t => FUNDS[t]?.ex === "Inzhur" || EXTRA[t]?.src === "inzhur";
export function orderFee(value, shares, fees) {
  if (!value) return 0;
  const f = value * (fees.pct || 0) / 100 + shares * (fees.perShare || 0) + (fees.perOrder || 0);
  return Math.max(f, fees.min || 0);
}

// held: {sleeveKey: usdValue} from the person's real holdings; prices: {TICKER: usdPrice}. Amount in USD.
export function buyPlan(p, a, amount, held, prices) {
  const ws = weights(p);
  const rows = ws.map(x => {
    const t = fundOf(x.key, p.sleeves[x.key], a.shareClass);
    return { key: x.key, t, w: x.w, price: prices[t], value: held?.[x.key] || 0, fees: noFee(t) ? {} : (a.fees || {}) };
  });
  const outside = Object.entries(held || {}).filter(([k]) => !rows.some(r => r.key === k)).reduce((s, [, v]) => s + v, 0);
  const have = rows.reduce((s, r) => s + r.value, 0) + outside;
  const after = have + amount;
  for (const r of rows) r.gap = Math.max(0, r.w * after - r.value);
  const fees = a.fees || {};
  // pick the funds that are furthest below target; keep each order at least minOrder
  const minOrder = Math.max(1, a.minOrder || 100);
  const maxOrders = Math.max(1, Math.floor(amount / minOrder));
  const cand = rows.filter(r => r.price && r.gap > 0).sort((x, y) => y.gap - x.gap);
  const chosen = cand.slice(0, maxOrders);
  const gapSum = chosen.reduce((s, r) => s + r.gap, 0) || 1;
  let cash = amount;
  for (const r of rows) { r.shares = 0; r.cost = 0; r.fee = 0; r.picked = chosen.includes(r); }
  for (const r of chosen) {
    const budget = amount * r.gap / gapSum;
    let n = Math.floor(budget / r.price);
    while (n > 0 && n * r.price + orderFee(n * r.price, n, r.fees) > budget + 1e-9) n--;
    r.shares = n;
  }
  const spend = () => rows.reduce((s, r) => s + (r.shares ? r.shares * r.price + orderFee(r.shares * r.price, r.shares, r.fees) : 0), 0);
  // spend what is left on single extra shares, biggest remaining gap first
  const topUp = list => {
    for (let guard = 0; guard < 500; guard++) {
      cash = amount - spend();
      const opts = list.filter(r => {
        const extra = r.price + orderFee((r.shares + 1) * r.price, r.shares + 1, r.fees) - (r.shares ? orderFee(r.shares * r.price, r.shares, r.fees) : 0);
        return extra <= cash + 1e-9;
      }).sort((x, y) => (y.gap - y.shares * y.price) - (x.gap - x.shares * x.price));
      if (!opts.length) break;
      opts[0].shares++;
    }
  };
  topUp(chosen);
  // a picked fund that got no shares frees its order slot for the next fund that fits the leftover
  const active = chosen.filter(r => r.shares > 0);
  for (const r of cand) {
    if (active.length >= maxOrders) break;
    if (active.includes(r)) continue;
    cash = amount - spend();
    if (r.price + orderFee(r.price, 1, r.fees) <= cash) { r.shares = 1; active.push(r); }
  }
  topUp(active);
  chosen.length = 0; chosen.push(...active);
  for (const r of rows) {
    r.cost = r.shares * (r.price || 0);
    r.fee = r.shares ? orderFee(r.cost, r.shares, r.fees) : 0;
  }
  const cost = rows.reduce((s, r) => s + r.cost, 0), fee = rows.reduce((s, r) => s + r.fee, 0);
  const tooExpensive = cand.filter(r => r.price > amount).map(r => r.t);
  return { rows, have, cost, fee, left: amount - cost - fee, feePct: cost ? fee / cost : 0, tooExpensive, skipped: cand.filter(r => !r.shares && !tooExpensive.includes(r.t)).map(r => r.t) };
}

// ---------- the person's real holdings ----------
// lots: [{id, t, qty, px (USD per share, optional), fee (USD, optional), date, cls (optional)}]
const FUND_CLS = {};
for (const s of SLEEVES) for (const o of s.options) for (const t of [o.acc, o.dist]) if (t) FUND_CLS[t] = s.key;
export function tickerInfo(t) {
  if (t === "CASH") return { cls: "cash", name: "Cash (USD)", known: true };
  if (FUNDS[t]) return { cls: FUND_CLS[t], name: FUNDS[t].name, known: true };
  if (/^UA\d{10}$/.test(t)) return { cls: "ovdp", name: "ОВДП " + t, known: true };
  if (EXTRA[t]) return { cls: EXTRA[t].cls, name: EXTRA[t].name, known: true };
  return { cls: null, name: "", known: false };
}
export function knownTickers() { return [...Object.keys(FUNDS), ...Object.keys(EXTRA), "CASH"].sort(); }

// Every lot is a cash flow: qty × price + fee. Buys have qty > 0, sells qty < 0 (their flow is what came out,
// minus the fee); CASH lots are deposits (+) and withdrawals / spending (−). So
//   invested = Σ flows of all lots,  value = Σ qty × current price,  result = value − invested.
// Buying with portfolio cash adds a −CASH lot, selling into cash a +CASH lot: the flows cancel and
// "invested" stays the same, exactly like moving money inside one account.
export function positions(lots, prices, manual = {}) {
  const by = {};
  for (const l of lots || []) {
    const t = l.t, info = tickerInfo(t);
    const r = by[t] ||= { t, cls: info.cls || l.cls || "other", name: info.name, qty: 0, flow: 0, fees: 0, buyQty: 0, buyCost: 0, unknown: false, lots: [] };
    if (!info.cls && l.cls) r.cls = l.cls;
    const q = +l.qty || 0, px = t === "CASH" ? 1 : (l.px == null || l.px === "" ? null : +l.px);
    r.qty += q; r.fees += +l.fee || 0; r.lots.push(l);
    if (px == null) { r.unknown = true; continue; }
    r.flow += q * px + (+l.fee || 0);
    if (q > 0) { r.buyQty += q; r.buyCost += q * px; }
  }
  const all = Object.values(by);
  for (const r of all) {
    if (Math.abs(r.qty) < 1e-9) r.qty = 0;
    r.avg = r.t !== "CASH" && r.buyQty ? r.buyCost / r.buyQty : null;
    r.price = r.t === "CASH" ? 1 : prices[r.t] ?? manual[r.t] ?? r.avg;
    r.priceSource = r.t === "CASH" || prices[r.t] != null ? "market" : manual[r.t] != null ? "manual" : r.avg != null ? "cost" : null;
    r.value = r.price ? r.qty * r.price : 0;
    r.costFull = !r.unknown;
    r.pl = r.costFull ? r.value - r.flow : null;                  // includes gains already taken by selling
    r.plPct = r.pl != null && r.buyCost ? r.pl / (r.buyCost + r.fees) : null;
    r.cost = r.flow - r.fees;
  }
  const rows = all.filter(r => r.qty > 0 || (r.t === "CASH" && r.qty !== 0));   // negative cash still counts in value
  const value = rows.reduce((s, r) => s + r.value, 0);
  for (const r of rows) r.w = value ? r.value / value : 0;
  const costed = all.filter(r => r.costFull);
  const invested = costed.reduce((s, r) => s + r.flow, 0);
  return {
    rows: rows.sort((a, b) => b.value - a.value), closed: all.filter(r => r.qty === 0 && r.t !== "CASH"), value,
    invested, pl: costed.reduce((s, r) => s + r.value, 0) - invested,
    fees: all.reduce((s, r) => s + r.fees, 0), cash: by.CASH ? by.CASH.qty : 0,
    byClass: rows.filter(r => r.value > 0).reduce((o, r) => (o[r.cls] = (o[r.cls] || 0) + r.value, o), {}),
  };
}
// The real holdings in the same shape as a model portfolio, so every analysis can run on it.
export function actualPortfolio(pos) {
  const sleeves = {};
  for (const s of SLEEVES) sleeves[s.key] = { on: false, w: 0, opt: 0 };
  for (const [k, v] of Object.entries(pos.byClass)) if (v > 0) sleeves[k] = { on: true, w: v / pos.value * 100, opt: 0 };
  return { level: 0, sleeves, actual: true };
}
// Plain-language advice comparing real holdings with the target model.
export function advice(pos, target, a, st) {
  const out = [];
  if (!pos.value) return { items: out, diffs: [], drift: 0, st };
  const tw = Object.fromEntries(weights(target).map(x => [x.key, x.w]));
  const keys = new Set([...Object.keys(tw), ...Object.keys(pos.byClass)]);
  const diffs = [...keys].map(k => ({ key: k, now: (pos.byClass[k] || 0) / pos.value, target: tw[k] || 0 }))
    .map(d => ({ ...d, gap: d.target - d.now, usd: (d.target - d.now) * pos.value })).sort((x, y) => y.gap - x.gap);
  for (const r of pos.rows) {
    if ((r.cls === "stock_us" || r.cls === "other") && r.w > 0.10) out.push({ k: "a_stock", v: { t: r.t, p: Math.round(r.w * 100) } });
    else if (r.w > 0.6 && r.cls !== "world") out.push({ k: "a_single", v: { t: r.t, p: Math.round(r.w * 100) } });
  }
  const crypto = (pos.byClass.crypto || 0) / pos.value;
  if (crypto > 0.10) out.push({ k: "a_crypto", v: { p: Math.round(crypto * 100) } });
  const cash = (pos.byClass.cash || 0) / pos.value;
  if (cash > 0.2 && horizonYears(a) >= 5) out.push({ k: "a_cash", v: { p: Math.round(cash * 100) } });
  const fees = pos.invested ? pos.fees / pos.invested : 0;
  if (fees > 0.01) out.push({ k: "a_fees", v: { p: (fees * 100).toFixed(1) } });
  if (pos.rows.some(r => !r.costFull)) out.push({ k: "a_nocost", v: {} });
  if (pos.rows.some(r => r.priceSource === "cost" || r.priceSource === null)) out.push({ k: "a_noprice", v: {} });
  const drift = diffs.reduce((s, d) => s + Math.abs(d.gap), 0) / 2;
  return { items: out, diffs, drift, st };
}

// Time-weighted return: growth of the portfolio with the effect of new money removed.
// Between two cash flows the return is value_end / value_start; the pieces are multiplied together.
// Buying with cash already in the portfolio is not a cash flow, so it changes nothing.
export function twr(lots, hist, pricesNow, manual = {}) {
  const usable = (lots || []).filter(l => l.t === "CASH" || (l.px != null && l.px !== ""));
  if (!usable.length) return null;
  const first = usable.reduce((m, l) => (l.date && (!m || l.date < m) ? l.date : m), null) || "0000-00-00";
  const ev = usable.map(l => ({ ...l, d: l.date || first })).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  const pxAt = (tk, d, held) => {
    if (tk === "CASH") return 1;
    const h = hist?.[tk];
    if (h?.length && h[0][0] <= d) { let p = h[0][1]; for (const [hd, hp] of h) { if (hd > d) break; p = hp; } return p; }
    const own = held.filter(l => l.t === tk && l.px != null);      // no history: assume the purchase price
    return own.length ? own.reduce((s, l) => s + l.qty * l.px, 0) / own.reduce((s, l) => s + l.qty, 0) : 0;
  };
  const valueAt = (held, d, now) => {
    const q = {};
    for (const l of held) q[l.t] = (q[l.t] || 0) + (+l.qty || 0);
    return Object.entries(q).reduce((s, [tk, n]) => s + n * (now ? (tk === "CASH" ? 1 : pricesNow[tk] ?? manual[tk] ?? pxAt(tk, "9999", held)) : pxAt(tk, d, held)), 0);
  };
  const held = []; let growth = 1, vAfter = 0;
  for (let i = 0; i < ev.length;) {
    const d = ev[i].d, today = [];
    while (i < ev.length && ev[i].d === d) today.push(ev[i++]);
    if (held.length && vAfter > 0) growth *= valueAt(held, d, false) / vAfter;
    const vBefore = held.length ? valueAt(held, d, false) : 0;
    const flow = today.reduce((s, l) => s + (+l.qty || 0) * (l.t === "CASH" ? 1 : +l.px) + (+l.fee || 0), 0);
    held.push(...today);
    vAfter = vBefore + flow;
  }
  const vNow = valueAt(held, null, true);
  if (vAfter > 0) growth *= vNow / vAfter;
  return growth - 1;
}
