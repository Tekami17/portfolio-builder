// Portfolio maths: risk profile, model portfolio, statistics, Monte Carlo, stress test, buy plan.
import { SLEEVES, SLEEVE, FUNDS, MODELS, CRYPTO_BY_LEVEL, CRYPTO_CAP, ASSUME, defaultCorr, BROKERS, HYPO, HIST_FALLBACK } from "./data.js";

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

export function fundOf(sleeveKey, st, shareClass) {
  const opt = SLEEVE[sleeveKey].options[st.opt || 0] || SLEEVE[sleeveKey].options[0];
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
function proxyVol(px, market) { return market?.stats?.vol?.[px] ?? ASSUME[px].vol; }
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
    const f = FUNDS[fundOf(x.key, p.sleeves[x.key], shareClass)];
    ret += x.w * ASSUME[px].ret;
    ter += x.w * (f?.ter || 0) / 100;
    wVolSum += x.w * proxyVol(px, market);
  }
  for (const a of ws) for (const b of ws) {
    varr += a.w * b.w * proxyVol(a.sleeve.proxy, market) * proxyVol(b.sleeve.proxy, market) * proxyCorr(a.sleeve.proxy, b.sleeve.proxy, market);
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
export function orderFee(value, shares, fees) {
  if (!value) return 0;
  const f = value * (fees.pct || 0) / 100 + shares * (fees.perShare || 0) + (fees.perOrder || 0);
  return Math.max(f, fees.min || 0);
}

// holdings: {TICKER: shares}; prices: {TICKER: usdPrice}. Amount in USD.
export function buyPlan(p, a, amount, holdings, prices) {
  const ws = weights(p);
  const rows = ws.map(x => {
    const t = fundOf(x.key, p.sleeves[x.key], a.shareClass);
    const price = prices[t];
    const sh = holdings?.[t] || 0;
    return { key: x.key, t, w: x.w, price, held: sh, value: price ? sh * price : 0 };
  });
  const have = rows.reduce((s, r) => s + r.value, 0);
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
    while (n > 0 && n * r.price + orderFee(n * r.price, n, fees) > budget + 1e-9) n--;
    r.shares = n;
  }
  const spend = () => rows.reduce((s, r) => s + (r.shares ? r.shares * r.price + orderFee(r.shares * r.price, r.shares, fees) : 0), 0);
  // spend what is left on single extra shares, biggest remaining gap first
  const topUp = list => {
    for (let guard = 0; guard < 500; guard++) {
      cash = amount - spend();
      const opts = list.filter(r => {
        const extra = r.price + orderFee((r.shares + 1) * r.price, r.shares + 1, fees) - (r.shares ? orderFee(r.shares * r.price, r.shares, fees) : 0);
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
    if (r.price + orderFee(r.price, 1, fees) <= cash) { r.shares = 1; active.push(r); }
  }
  topUp(active);
  chosen.length = 0; chosen.push(...active);
  for (const r of rows) {
    r.cost = r.shares * (r.price || 0);
    r.fee = r.shares ? orderFee(r.cost, r.shares, fees) : 0;
  }
  const cost = rows.reduce((s, r) => s + r.cost, 0), fee = rows.reduce((s, r) => s + r.fee, 0);
  const tooExpensive = cand.filter(r => r.price > amount).map(r => r.t);
  return { rows, have, cost, fee, left: amount - cost - fee, feePct: cost ? fee / cost : 0, tooExpensive, skipped: cand.filter(r => !r.shares && !tooExpensive.includes(r.t)).map(r => r.t) };
}
