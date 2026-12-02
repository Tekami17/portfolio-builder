import { t, getLang, setLang } from "./i18n.js";
import { SLEEVES, MODEL_SLEEVES, SLEEVE, FUNDS, EXTRA, ASSUME, BROKERS, CURRENCIES, CRYPTO_CAP } from "./data.js";
import { LIB, recalc } from "./library.js";
import * as E from "./engine.js";
import * as S from "./store.js";
import { donut, fan, bars } from "./charts.js";

const $ = (s, el = document) => el.querySelector(s);
const app = $("#app");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Five main sections (bottom bar on phones, sidebar on desktop); some have sub-pages.
const GROUPS = [
  { key: "home", tabs: ["overview"], icon: '<path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z"/>' },
  { key: "mine", tabs: ["holdings"], icon: '<circle cx="12" cy="12" r="8"/><path d="M12 4v8l6 4"/>' },
  { key: "plan", tabs: ["portfolio", "edit", "buy"], icon: '<path d="M5 19V9M12 19V5M19 19v-7"/>' },
  { key: "analysis", tabs: ["forecast", "stress", "divers"], icon: '<path d="M4 18l5-6 4 3 7-9"/>' },
  { key: "library", tabs: ["lib_etf", "lib_stocks", "lib_ovdp", "lib_bonds", "lib_inzhur"], icon: '<path d="M5 4h4v16H5zM10 4h4v16h-4z"/><path d="M15.5 5l3.8-1 3 15.4-3.8 1z"/>' },
  { key: "more", tabs: ["profile", "learn", "account"], icon: '<circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/>' },
];
const TABS = GROUPS.flatMap(g => g.tabs);
const groupOf = tab => GROUPS.find(g => g.tabs.includes(tab));

const st = {
  user: null, demo: false, profile: null, market: null, view: "loading", ob: 0, authMode: "signin",
  msg: null, err: null, saveState: "", real: false, stressAmt: null, enroll: null, installEvt: null,
};

// ---------- formatting ----------
const locale = () => getLang() === "uk" ? "uk-UA" : "en-US";
const A = () => st.profile.answers;
const fxRate = () => st.market?.fx?.[A().currency] ?? (A().currency === "USD" ? 1 : 1);
const toUSD = x => (+x || 0) / fxRate();
const fromUSD = x => (+x || 0) * fxRate();
function money(usd, cur = A().currency, digits = 0) {
  const v = cur === "USD" ? usd : fromUSD(usd);
  try { return new Intl.NumberFormat(locale(), { style: "currency", currency: cur, maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v); }
  catch { return Math.round(v) + " " + cur; }
}
const usd = (v, d = 2) => (v < 0 ? "−" : "") + "$" + new Intl.NumberFormat(locale(), { maximumFractionDigits: d, minimumFractionDigits: d }).format(Math.abs(v));
const pc = (x, d = 1) => (x * 100).toFixed(d).replace(".", getLang() === "uk" ? "," : ".") + "%";
const num = (x, d = 0) => new Intl.NumberFormat(locale(), { maximumFractionDigits: d }).format(x);
const sleeveName = k => t("sleeve_" + k);
// What a holding actually is (bitcoin is a coin, not an ETF; a Freedom bond is a corporate bond, ...)
function assetLabel(tk, cls) {
  if (tk === "CASH") return t("al_cash");
  if (EXTRA[tk]?.coin) return tk === "BTC" ? t("al_btc") : t("al_coin");
  if (cls === "stock_us") return t("al_stock");
  if (cls === "crypto") return FUNDS[tk] || EXTRA[tk] ? t("al_cryptoetf") : t("al_coin");
  if (cls === "gold" && !FUNDS[tk] && !EXTRA[tk]) return t("al_gold");
  return sleeveName(cls);
}

// ---------- persistence ----------
let saveTimer = null;
function changed(render = true) {
  st.profile.updated = new Date().toISOString();
  st.saveState = t("saving"); paintSave();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try { await S.saveProfile(st.user, st.profile); st.saveState = t("saved"); }
    catch (e) { console.error(e); st.saveState = t("save_failed") + (e?.message ? " (" + e.message + ")" : ""); }
    paintSave();
  }, 700);
  if (render) draw();
}
function paintSave() { const el = $("#savestate"); if (el) el.textContent = st.saveState; }

const lotId = () => Math.random().toString(36).slice(2, 10);
function newProfile() {
  return { v: 2, answers: E.defaultAnswers(), portfolio: null, lots: [], manualPx: {}, onboarded: false, accepted: false };
}
function rebuild() {
  const rp = E.riskProfile(A());
  st.profile.portfolio = E.buildPortfolio(A(), rp.level);
  if (A().maxFunds) E.limitFunds(st.profile.portfolio, A().maxFunds, heldByClass());
}
const heldByClass = () => { try { return pos().byClass; } catch { return {}; } };

// ---------- boot ----------
async function boot() {
  fetch("data/market.json", { cache: "no-cache" }).then(r => r.json()).then(m => { st.market = m; if (st.view === "app") draw(); }).catch(() => {});
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); st.installEvt = e; });
  window.addEventListener("hashchange", () => { if (st.view === "app") draw(); });
  if (S.sb) {
    S.sb.auth.onAuthStateChange((evt) => {
      if (evt === "PASSWORD_RECOVERY") { st.view = "recover"; draw(); }
      if (evt === "SIGNED_OUT") { st.user = null; st.profile = null; st.view = "auth"; draw(); }
    });
  }
  try {
    st.user = await S.currentUser();
    if (st.user) await afterLogin();
    else if (localStorage.getItem("pb_demo")) { st.demo = true; await openProfile(); }
    else { st.view = location.hash.includes("type=recovery") ? "recover" : "auth"; draw(); }
  } catch (e) { st.err = e.message; st.view = "auth"; draw(); }
}

async function afterLogin() {
  const m = await S.mfaStatus();
  if (m.need) { st.view = "mfa"; draw(); return; }
  await openProfile();
}
async function openProfile() {
  st.view = "loading"; draw();
  try {
    st.profile = (await S.loadProfile(st.user)) || newProfile();
    st.profile.answers = { ...E.defaultAnswers(), ...st.profile.answers };
    st.profile.lots ||= []; st.profile.manualPx ||= {};
    if (st.profile.holdings) {   // v1 kept only share counts
      for (const [tk, n] of Object.entries(st.profile.holdings)) if (n > 0) st.profile.lots.push({ id: lotId(), t: tk, qty: n, px: null, fee: null, date: null });
      delete st.profile.holdings;
    }
    if (st.profile._offline) st.msg = t("offline");
  } catch (e) { st.err = e.message; st.profile = newProfile(); }
  st.view = st.profile.onboarded && st.profile.portfolio ? "app" : "onboard";
  st.ob = 0;
  draw();
}

// ---------- top-level draw ----------
function draw() {
  document.title = t("app");
  const v = st.view;
  if (v === "loading") app.innerHTML = `<div class="center"><div class="spinner"></div><p class="muted">${t("loading")}</p></div>`;
  else if (v === "auth") app.innerHTML = authView();
  else if (v === "recover") app.innerHTML = recoverView();
  else if (v === "mfa") app.innerHTML = mfaView();
  else if (v === "onboard") app.innerHTML = onboardView();
  else app.innerHTML = shell();
  if (v === "app") afterShell();
  const first = $("[autofocus]"); if (first && v !== "app") first.focus();
}

function langSwitch() {
  return `<div class="lang">${["uk", "en"].map(l => `<button class="chip ${getLang() === l ? "on" : ""}" data-act="lang" data-v="${l}">${l === "uk" ? "UA" : "EN"}</button>`).join("")}</div>`;
}
function flash() {
  return (st.err ? `<div class="alert down">${esc(st.err)}</div>` : "") + (st.msg ? `<div class="alert">${esc(st.msg)}</div>` : "");
}

// ---------- auth ----------
function authView() {
  const m = st.authMode;
  const form = !S.configured ? `<div class="alert">${t("not_configured")}</div>` : m === "forgot" ? `
    <form data-form="forgot" class="stack">
      <label>${t("email")}<input type="email" name="email" required autocomplete="email" autofocus></label>
      <button class="btn primary">${t("forgot")}</button>
      <button type="button" class="link" data-act="authmode" data-v="signin">${t("back")}</button>
    </form>` : `
    <div class="seg">${["signin", "signup"].map(x => `<button class="${m === x ? "on" : ""}" data-act="authmode" data-v="${x}">${t(x)}</button>`).join("")}</div>
    <form data-form="${m}" class="stack">
      <label>${t("email")}<input type="email" name="email" required autocomplete="email" autofocus></label>
      <label>${t("password")}<input type="password" name="password" required minlength="8" autocomplete="${m === "signup" ? "new-password" : "current-password"}"></label>
      ${m === "signup" ? `<label>${t("password2")}<input type="password" name="password2" required minlength="8" autocomplete="new-password"></label><p class="hint">${t("pw_hint")}</p>` : ""}
      <button class="btn primary">${t(m)}</button>
      ${m === "signin" ? `<button type="button" class="link" data-act="authmode" data-v="forgot">${t("forgot")}</button>` : ""}
    </form>`;
  return `<div class="auth">
    <div class="auth-top">${logo()}${langSwitch()}</div>
    <h1>${t("app")}</h1><p class="muted">${t("tagline")}</p>
    <div class="card">${flash()}${form}</div>
    <button class="btn ghost wide" data-act="demo">${t("demo")}</button>
    <p class="hint center-t">${t("demo_note")}</p>
    <p class="fine">${t("disclaimer_short")}</p>
  </div>`;
}
function recoverView() {
  return `<div class="auth"><div class="auth-top">${logo()}${langSwitch()}</div>
    <div class="card">${flash()}<form data-form="recover" class="stack">
      <label>${t("new_password")}<input type="password" name="password" minlength="8" required autocomplete="new-password" autofocus></label>
      <button class="btn primary">${t("set_password")}</button></form></div></div>`;
}
function mfaView() {
  return `<div class="auth"><div class="auth-top">${logo()}${langSwitch()}</div>
    <h1>${t("mfa_title")}</h1><p class="muted">${t("mfa_prompt")}</p>
    <div class="card">${flash()}<form data-form="mfa" class="stack">
      <label>${t("code")}<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required autofocus class="code"></label>
      <button class="btn primary">${t("verify")}</button>
      <button type="button" class="link" data-act="signout">${t("signout")}</button></form></div></div>`;
}
const logo = () => `<div class="logo"><svg viewBox="0 0 32 32" width="28" height="28"><circle cx="16" cy="16" r="11" fill="none" stroke="#2f5fd0" stroke-width="6" stroke-dasharray="38 100"/><circle cx="16" cy="16" r="11" fill="none" stroke="#1f8a7a" stroke-width="6" stroke-dasharray="0 38 18 100"/><circle cx="16" cy="16" r="11" fill="none" stroke="#b7791f" stroke-width="6" stroke-dasharray="0 56 13 100"/></svg></div>`;

// ---------- onboarding ----------
const OB_STEPS = ["welcome", "goal", "money", "expect", "risk1", "risk2", "prefs"];
function onboardView() {
  const a = A(), step = OB_STEPS[st.ob], n = OB_STEPS.length;
  let body = "";
  if (step === "welcome") body = `<h1>${t("ob_welcome_t")}</h1><p class="muted">${t("ob_welcome_p")}</p>
    <div class="card fine-card"><p class="small">${t("disclaimer")}</p>
    <label class="check"><input type="checkbox" data-bind="accepted" ${st.profile.accepted ? "checked" : ""}> ${t("ob_accept")}</label></div>`;
  if (step === "goal") body = `<h1>${t("ob_goal_t")}</h1>
    <div class="choices">
      <button class="choice ${a.hasGoal ? "on" : ""}" data-act="set" data-k="hasGoal" data-v="true">${t("goal_yes")}</button>
      <button class="choice ${!a.hasGoal ? "on" : ""}" data-act="set" data-k="hasGoal" data-v="false">${t("goal_no")}</button>
    </div>
    ${a.hasGoal ? `<div class="grid2">
      <label>${t("goal_amount")} (${a.currency})<input type="number" min="0" step="1000" data-bind="goalAmount" value="${a.goalAmount}"></label>
      <label>${t("goal_year")}<input type="number" min="${E.THIS_YEAR + 1}" max="${E.THIS_YEAR + 60}" data-bind="goalYear" value="${a.goalYear}"></label></div>`
      : `<label>${t("horizon")}: <b data-out="horizon">${t("years", { n: a.horizon })}</b><input type="range" min="1" max="40" data-bind="horizon" value="${a.horizon}"></label>`}`;
  if (step === "money") body = `<h1>${t("ob_money_t")}</h1>
    <label>${t("currency")}<select data-bind="currency">${CURRENCIES.map(c => `<option ${c === a.currency ? "selected" : ""}>${c}</option>`).join("")}</select></label>
    <div class="grid2"><label>${t("capital")}<input type="number" min="0" step="100" data-bind="capital" value="${a.capital}"></label>
    <label>${t("monthly")}<input type="number" min="0" step="50" data-bind="monthly" value="${a.monthly}"></label></div>
    ${a.currency !== "USD" && st.market?.fx?.[a.currency] ? `<p class="hint">${t("fx_note", { r: num(st.market.fx[a.currency], 2), c: a.currency })}</p>` : ""}`;
  if (step === "expect") body = `<h1>${t("ob_expect_t")}</h1><p class="muted">${t("ob_expect_p")}</p>
    <label>${t("exp_return")}: <b data-out="expReturn">${a.expReturn}%</b><input type="range" min="1" max="20" step="0.5" data-bind="expReturn" value="${a.expReturn}"></label>`;
  if (step === "risk1" || step === "risk2") {
    const qs = step === "risk1" ? E.RISK_QUESTIONS.slice(0, 3) : E.RISK_QUESTIONS.slice(3);
    body = `<h1>${t("ob_risk_t")}</h1><p class="muted">${t("ob_risk_p")}</p>` + qs.map(q => `<div class="q"><h3>${t(q)}</h3><div class="choices">
      ${t(q + "_o").map((o, i) => `<button class="choice ${a.risk[q] === i ? "on" : ""}" data-act="risk" data-q="${q}" data-v="${i}">${o}</button>`).join("")}</div></div>`).join("");
  }
  if (step === "prefs") body = `<h1>${t("ob_prefs_t")}</h1>
    <div class="q"><h3>${t("crypto_q")}</h3><div class="choices row">
      <button class="choice ${a.crypto ? "on" : ""}" data-act="set" data-k="crypto" data-v="true">${t("yes")}</button>
      <button class="choice ${!a.crypto ? "on" : ""}" data-act="set" data-k="crypto" data-v="false">${t("no")}</button></div></div>
    <div class="q"><h3>${t("share_q")}</h3><div class="choices">
      <button class="choice ${a.shareClass === "acc" ? "on" : ""}" data-act="set" data-k="shareClass" data-v="acc"><b>${t("acc")}</b><span>${t("acc_p")}</span></button>
      <button class="choice ${a.shareClass === "dist" ? "on" : ""}" data-act="set" data-k="shareClass" data-v="dist"><b>${t("dist")}</b><span>${t("dist_p")}</span></button></div></div>
    <div class="q"><h3>${t("broker_q")}</h3>${brokerFields()}</div>`;
  const canNext = step === "welcome" ? st.profile.accepted : step.startsWith("risk") ? (step === "risk1" ? E.RISK_QUESTIONS.slice(0, 3) : E.RISK_QUESTIONS.slice(3)).every(q => a.risk[q] != null) : true;
  return `<div class="ob">
    <div class="ob-top">${logo()}<span class="muted small">${t("step", { a: st.ob + 1, b: n })}</span>${langSwitch()}</div>
    <div class="progress"><i style="width:${(st.ob + 1) / n * 100}%"></i></div>
    <div class="ob-body">${flash()}${body}</div>
    <div class="ob-nav">
      ${st.ob > 0 ? `<button class="btn ghost" data-act="ob" data-v="-1">${t("back")}</button>` : (st.profile.onboarded ? `<button class="btn ghost" data-act="ob-cancel">${t("cancel")}</button>` : "<span></span>")}
      <button class="btn primary" data-act="ob" data-v="1" ${canNext ? "" : "disabled"}>${st.ob === n - 1 ? t("finish") : t("next")}</button>
    </div></div>`;
}
function brokerFields() {
  const a = A();
  return `<select data-bind="broker">${Object.keys(BROKERS).map(b => `<option value="${b}" ${a.broker === b ? "selected" : ""}>${t("b_" + b)}</option>`).join("")}</select>
    <div class="grid4 fees">
      <label>${t("fee_pct")}<input type="number" step="0.01" min="0" data-fee="pct" value="${a.fees.pct}"></label>
      <label>${t("fee_share")}<input type="number" step="0.001" min="0" data-fee="perShare" value="${a.fees.perShare}"></label>
      <label>${t("fee_order")}<input type="number" step="0.1" min="0" data-fee="perOrder" value="${a.fees.perOrder}"></label>
      <label>${t("fee_min")}<input type="number" step="0.1" min="0" data-fee="min" value="${a.fees.min}"></label></div>`;
}

// Supabase returns the QR as "data:image/svg+xml;utf-8,<svg ...>" with raw quotes; encode it so it is a valid image URL.
function qrSrc(q) {
  q = String(q || "");
  const i = q.indexOf("<svg");
  if (i >= 0) return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(q.slice(i));
  return q;
}

// ---------- app shell ----------
function curTab() { let h = location.hash.replace("#/", ""); if (h === "funds") h = "lib_etf"; return TABS.includes(h) ? h : "overview"; }
const navIcon = g => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${g.icon}</svg>`;
function shell() {
  const tab = curTab(), grp = groupOf(tab);
  return `<header class="top">${logo()}<b class="brand">${t("app")}</b><span id="savestate" class="muted small">${st.saveState}</span>
      <span class="grow"></span>${langSwitch()}</header>
    <div class="layout">
    <nav class="side">${GROUPS.map(g => g.tabs.length === 1
      ? `<a href="#/${g.tabs[0]}" class="top1 ${g === grp ? "on" : ""}">${navIcon(g)}<span>${t("g_" + g.key)}</span></a>`
      : `<div class="ghead ${g === grp ? "on" : ""}">${navIcon(g)}<span>${t("g_" + g.key)}</span></div>
        <div class="sub">${g.tabs.map(x => `<a href="#/${x}" class="${x === tab ? "on" : ""}">${t("t_" + x)}</a>`).join("")}</div>`).join("")}</nav>
    <main id="main">${flash()}${st.demo ? `<div class="alert small">${t("demo_note")}</div>` : ""}<div id="tab">${page(tab)}</div>
      <p class="fine">${t("disclaimer_short")} <a href="#/learn">${t("ln_disc")}</a></p></main></div>
    <nav class="bottom">${GROUPS.map(g => `<a href="#/${g === grp ? tab : g.tabs[0]}" class="${g === grp ? "on" : ""}">${navIcon(g)}<span>${t("gs_" + g.key)}</span></a>`).join("")}</nav>`;
}
function afterShell() { const tab = curTab(); if (st.lastTab !== tab) { st.lastTab = tab; window.scrollTo(0, 0); } if ($('form[data-form="trade"]')) tradeAuto(st.tprefill ? "t" : null); }

// A page = header (title, one-line intro, "View" menu) + optional sub-tabs + sections the person can hide.
const hiddenOf = tab => st.profile.view?.hidden?.[tab] || [];
function page(tab) {
  const pg = PAGES[tab](), grp = groupOf(tab), hid = hiddenOf(tab);
  const secs = pg.sections.filter(x => x && x.html != null);
  const menu = secs.filter(x => x.title).length > 1 ? `<details class="viewmenu"><summary>${t("view")} ▾</summary><div class="menu">
      <p class="muted small">${t("view_p")}</p>
      ${secs.filter(x => x.title).map(x => `<label class="check"><input type="checkbox" data-sec="${tab}:${x.id}" ${hid.includes(x.id) ? "" : "checked"}> ${x.title}</label>`).join("")}
      ${hid.length ? `<button class="link" data-act="showall" data-v="${tab}">${t("view_all")}</button>` : ""}</div></details>` : "";
  const shown = secs.filter(x => !hid.includes(x.id));
  const crumb = grp.tabs.length > 1 ? `<div class="crumb">${t("g_" + grp.key)} <span>›</span> ${t("t_" + tab)}</div>` : "";
  return `<div class="phead"><div>${crumb}<h1>${t("t_" + tab)} ${info(pg.intro)}</h1><p class="muted">${t("pd_" + tab)}</p></div>${menu}</div>
    ${grp.tabs.length > 1 ? `<div class="subtabs">${grp.tabs.map(x => `<a href="#/${x}" class="${x === tab ? "on" : ""}">${t("t_" + x)}</a>`).join("")}</div>` : ""}
    ${pg.head || ""}
    <div class="grid">${shown.map(x => x.bare
      ? `<section class="bare ${x.span || ""}" data-id="${x.id}">${x.title ? `<h3 class="sect">${x.title}</h3>` : ""}${x.html}</section>`
      : `<section class="card ${x.span || ""} ${x.cls || ""}" data-id="${x.id}">${x.title ? `<h3>${x.title} ${info(x.info)}</h3>` : ""}${x.html}</section>`).join("")}</div>
    ${!shown.length ? `<div class="card"><p class="muted">${t("view_empty")}</p><button class="btn small" data-act="showall" data-v="${tab}">${t("view_all")}</button></div>` : ""}`;
}

// ---------- shared pieces ----------
function P() {   // older saved profiles may miss newer classes: add them switched off
  const p = st.profile.portfolio;
  if (p?.sleeves) for (const s of SLEEVES) p.sleeves[s.key] ||= { on: false, w: 0, opt: 0 };
  return p;
}
const stats = (p = P()) => E.stats(p, A().shareClass, st.market);
const pos = () => E.positions(st.profile.lots, prices(), st.profile.manualPx);
const hasActual = () => pos().value > 0;
const twrNow = () => E.twr(st.profile.lots, st.market?.hist, prices(), st.profile.manualPx);
function returnKpis(ps) {
  const r = twrNow();
  return `${kv(t("hd_pl"), (ps.pl > 0 ? "+" : "") + usd(ps.pl, 0), ps.invested ? t("hd_on_invested", { p: pc(ps.pl / ps.invested, 1) }) : "", ps.pl < 0 ? "dn" : "up")}
    ${r != null ? kv(t("hd_twr"), (r > 0 ? "+" : "") + pc(r, 1), t("hd_twr_p"), r < 0 ? "dn" : "up") : ""}`;
}
const useActual = () => st.basis !== "model" && hasActual();
const BP = () => useActual() ? E.actualPortfolio(pos()) : P();      // portfolio the analysis tabs look at
function basisSwitch() {
  if (!hasActual()) return "";
  return `<div class="basisrow"><span class="muted small">${t("basis_l")}</span><div class="seg basis">${["actual", "model"].map(b => `<button class="${(useActual() ? "actual" : "model") === b ? "on" : ""}" data-act="basis" data-v="${b}">${t("basis_" + b)}</button>`).join("")}</div></div>`;
}
function prices() {
  const out = {};
  for (const [tk, f] of Object.entries(st.market?.prices || {})) out[tk] = f.usd;
  return out;
}
function levelName(l) { return t("lvl" + l); }
function kpis(s) {
  const a = A(), years = E.horizonYears(a);
  const mc = mcRun();
  const goal = a.hasGoal ? toUSD(a.goalAmount) : null;
  return `<div class="kpis">
    <div class="kpi"><span>${t("exp_ret")}</span><b>${pc(s.ret)}</b><em>${t("per_year")}, ${t("after_fees")}</em></div>
    <div class="kpi"><span>${t("volatility")}</span><b>±${pc(s.vol, 0)}</b><em>${t("per_year")}</em></div>
    <div class="kpi"><span>${t("bad_year")}</span><b class="${s.badYear < 0 ? "dn" : ""}">${pc(s.badYear, 0)}</b></div>
    ${goal ? `<div class="kpi"><span>${t("goal_prob")}</span><b>${Math.round(E.probAtLeast(mc.last, goal) * 100)}%</b><em>${money(goal)} ${t("by_year", { y: a.goalYear })}</em></div>`
      : `<div class="kpi"><span>${t("median_result")}</span><b>${money(mc.bands[years].p50)}</b><em>${t("by_year", { y: E.THIS_YEAR + years })}</em></div>`}
  </div>`;
}
let mcCache = { key: "", res: null };
function mcRun(p = P(), capUSD = null) {
  const a = A(), s = stats(p), years = E.horizonYears(a);
  const capital = capUSD ?? toUSD(a.capital);
  const key = [capital, a.monthly, a.currency, s.ret, s.vol, years, st.real, fxRate()].join("|");
  if (mcCache.key !== key) mcCache = { key, res: E.monteCarlo({ capital, monthly: toUSD(a.monthly), ret: s.ret, vol: s.vol, years, real: st.real }) };
  return mcCache.res;
}
function slices() {
  return E.weights(P()).map(x => ({ label: E.fundOf(x.key, P().sleeves[x.key], A().shareClass), sub: sleeveName(x.key), w: x.w, color: x.sleeve.color }));
}
const realityBad = () => E.realityCheck(A(), P(), st.market, toUSD).issues.length > 0;
function realityCard() {
  const a = A(), rc = E.realityCheck(a, P(), st.market, toUSD);
  if (!rc.issues.length) return `<p class="up">✓ ${t("rc_ok")}</p>`;
  let html = "";
  const fixes = [];
  for (const i of rc.issues) {
    if (i.k === "rc_unrealistic") { html += `<p>${t(i.k, i.v)}</p>`; fixes.push(["expect", (rc.st.ret * 100).toFixed(1), t("fix_expect", { r: (rc.st.ret * 100).toFixed(1) })]); }
    if (i.k === "rc_expect") {
      html += `<p>${t(i.k, i.v)}${i.v.need ? " " + t("rc_need_level", { n: i.v.need }) : ""}</p>`;
      fixes.push(["expect", i.v.r, t("fix_expect", { r: i.v.r })]);
      if (i.v.need && i.v.need <= 5) fixes.push(["level", i.v.need, t("fix_level", { n: i.v.need })]);
    }
    if (i.k === "rc_goal") {
      html += `<p>${i.v.req === null ? t("rc_goal_impossible") : t("rc_goal", i.v)}</p>`;
      fixes.push(["monthly", Math.ceil(fromUSD(i.v.monthly) / 10) * 10, t("fix_monthly", { m: money(i.v.monthly) })]);
      if (i.v.year) fixes.push(["year", i.v.year, t("fix_year", { y: i.v.year })]);
      fixes.push(["goal", Math.floor(fromUSD(i.v.goal) / 1000) * 1000, t("fix_goal", { g: money(i.v.goal) })]);
      const p = E.riskProfile(a);
      if (p.level < 5 && !p.caps.length) fixes.push(["level", p.level + 1, t("fix_level", { n: p.level + 1 })]);
    }
  }
  const seen = new Set();
  html += `<p class="muted small">${t("rc_options")}</p><div class="btnrow">${fixes.filter(f => { const k = f[0] + f[1]; if (seen.has(k)) return false; seen.add(k); return true; })
    .map(f => `<button class="btn small" data-act="fix" data-k="${f[0]}" data-v="${f[1]}">${f[2]}</button>`).join("")}</div>`;
  return html;
}

// ---------- pages ----------
function levelBlock(rp) {
  return `<div class="level"><b>${rp.level}</b><div><div class="lname">${levelName(rp.level)}</div><div class="muted small">${t("level")} ${t("level_n", { n: rp.level })}</div></div></div>${levelBar(rp.level)}`;
}
// Small "i" icon: the explanation shows on hover (computer) or tap (phone) instead of taking space on the page.
const info = text => text ? `<span class="info" tabindex="0" role="note" aria-label="${esc(text)}" data-tip="${esc(text)}">i</span>` : "";
const cashUSD = () => (st.profile.lots || []).filter(l => l.t === "CASH").reduce((s, l) => s + (+l.qty || 0), 0);
const HOLD_CLASSES = ["us", "exus", "em", "world", "staples", "health", "energy", "tech", "tbills", "bonds", "bond_corp", "ovdp", "reit_ua", "fund_ua", "commod", "gold", "crypto", "stock_us", "cash", "other"];
const plCell = (v, p) => v == null ? `<span class="muted">—</span>` : `<span class="${v < 0 ? "dn" : "up"}">${v > 0 ? "+" : ""}${usd(v, 0)}</span>${p != null ? `<div class="muted small">${v > 0 ? "+" : ""}${pc(p, 1)}</div>` : ""}`;
function posTable(ps) {
  return `<div class="tblwrap"><table class="tbl pos-t"><thead><tr><th>${t("hd_asset")}</th><th class="r">${t("buy_shares")}</th><th class="r hm">${t("hd_avg")}</th><th class="r hm">${t("price")}</th><th class="r">${t("hd_value")}</th><th class="r">${t("hd_result")}</th><th class="r hm">${t("hd_share")}</th><th></th></tr></thead><tbody>
    ${ps.rows.map(r => {
      const unknown = !E.tickerInfo(r.t).known && r.t !== "CASH";
      return `<tr><td><div class="tk"><i class="dot" style="background:${SLEEVE[r.cls]?.color || "#4b5563"}"></i><b>${esc(r.t)}</b></div><div class="muted small">${assetLabel(r.t, r.cls)}</div>
          ${unknown ? `<details class="mini"><summary>✎</summary><label class="small">${t("hd_manual")} $<input type="number" step="0.0001" min="0" class="sm" data-mpx="${esc(r.t)}" value="${st.profile.manualPx[r.t] ?? ""}"></label>
            <label class="small">${t("hd_class")}<select class="sm" data-setcls="${esc(r.t)}">${HOLD_CLASSES.map(k => `<option value="${k}" ${k === r.cls ? "selected" : ""}>${sleeveName(k)}</option>`).join("")}</select></label></details>` : ""}</td>
        <td class="r">${r.t === "CASH" ? "" : num(r.qty, 4)}</td>
        <td class="r hm">${r.avg != null ? usd(r.avg) : "—"}</td>
        <td class="r hm">${r.t === "CASH" ? "" : (r.price != null ? usd(r.price) : "—") + (r.priceSource === "manual" ? " ✎" : r.priceSource === "cost" ? " *" : "")}</td>
        <td class="r"><b>${usd(r.value, 0)}</b></td>
        <td class="r">${r.t === "CASH" ? "" : plCell(r.pl, r.plPct)}</td>
        <td class="r hm">${pc(r.w, 1)}</td>
        <td class="r nowrap">${r.t === "CASH" ? `<button class="ib" data-act="tquick" data-m="deposit" title="${t("tm_deposit")}">+</button><button class="ib" data-act="tquick" data-m="withdraw" title="${t("tm_withdraw")}">−</button>`
          : `<button class="ib" data-act="tquick" data-m="buy" data-v="${esc(r.t)}" title="${t("tm_buy")}">+</button><button class="ib" data-act="tquick" data-m="sell" data-v="${esc(r.t)}" title="${t("tm_sell")}">−</button>`}</td></tr>`;
    }).join("")}</tbody></table></div>${ps.rows.some(r => r.priceSource === "cost") ? `<p class="hint">* ${t("hd_costprice")}</p>` : ""}`;
}
function lotKind(l) {
  if (l.t === "CASH") return l.note ? (l.qty < 0 ? t("tk_paid", { t: l.note }) : t("tk_sold", { t: l.note })) : (l.qty < 0 ? t("tm_withdraw") : t("tm_deposit"));
  return l.qty < 0 ? t("tm_sell") : t("tm_buy");
}
function historyTable() {
  const lots = [...(st.profile.lots || [])].sort((a, b) => (b.date || "") < (a.date || "") ? -1 : (b.date || "") > (a.date || "") ? 1 : 0);
  return `<div class="tblwrap"><table class="tbl hist"><thead><tr><th>${t("hd_date")}</th><th>${t("hd_op")}</th><th>${t("hd_asset")}</th><th class="r hm">${t("buy_shares")}</th><th class="r hm">${t("price")}</th><th class="r hm">${t("buy_fee")}</th><th class="r">${t("hd_sum")}</th><th></th></tr></thead><tbody>
    ${lots.map(l => { const cash = l.t === "CASH", px = cash ? 1 : l.px; const sum = px == null || px === "" ? null : Math.abs(l.qty * px) + (cash ? 0 : (l.qty < 0 ? -(+l.fee || 0) : (+l.fee || 0)));
      return `<tr class="${cash && l.note ? "dim" : ""}"><td class="nowrap">${l.date || "—"}</td><td>${lotKind(l)}</td><td>${cash ? t("al_cash") : `<b>${esc(l.t)}</b>`}</td>
        <td class="r hm">${cash ? "" : num(Math.abs(l.qty), 4)}</td><td class="r hm">${cash ? "" : (px != null && px !== "" ? usd(+px) : "?")}</td><td class="r hm">${l.fee ? usd(+l.fee) : ""}</td>
        <td class="r">${sum != null ? usd(sum) : "—"}</td><td class="r"><button class="ib dn" data-act="dellot" data-v="${l.id}" title="${t("delete")}">✕</button></td></tr>`; }).join("")}</tbody></table></div>`;
}
const TMODES = ["buy", "sell", "deposit", "withdraw"];
function tradeForm() {
  const m = st.tmode || "buy", cashMode = m === "deposit" || m === "withdraw", c = cashUSD();
  const names = E.knownTickers().map(k => `<option value="${k}">${esc(E.tickerInfo(k).name || "")}</option>`).join("");
  const held = pos().rows.filter(r => r.t !== "CASH").map(r => `<option value="${r.t}">${esc(r.name || "")}</option>`).join("");
  return `<div class="seg tmodes">${TMODES.map(x => `<button type="button" class="${x === m ? "on" : ""}" data-act="tmode" data-v="${x}">${t("tm_" + x)}</button>`).join("")}</div>
    <form data-form="trade" class="trade" autocomplete="off">
      ${cashMode ? `<label>${t("hd_amount")}<input name="qty" type="number" step="any" min="0" required autofocus data-tf="qty"></label>`
      : `<label>${t("hd_ticker")}<input name="t" list="tk-list" required maxlength="15" placeholder="VUAA" data-tf="t" value="${esc(st.tprefill || "")}"><datalist id="tk-list">${m === "sell" ? held : names}</datalist></label>
         <label>${t("buy_shares")}<input name="qty" type="number" step="any" min="0" required data-tf="qty"></label>
         <label>${t("hd_px")}<input name="px" type="number" step="any" min="0" data-tf="px"></label>
         <label>${t("hd_fee")}<input name="fee" type="number" step="any" min="0" data-tf="fee" placeholder="0"></label>`}
      <label>${t("hd_date")}<input name="date" type="date" value="${new Date().toISOString().slice(0, 10)}"></label>
      ${m === "buy" ? `<label id="clsbox" style="display:none">${t("hd_class")}<select name="cls">${HOLD_CLASSES.map(k => `<option value="${k}">${sleeveName(k)}</option>`).join("")}</select></label>` : ""}
      ${m === "buy" ? `<label class="check cashbox"><input type="checkbox" name="cash" ${c > 0 ? "checked" : ""}> ${t("hd_fromcash", { c: usd(c, 2) })} ${info(t("hd_fromcash_p"))}</label>`
        : m === "sell" ? `<label class="check cashbox"><input type="checkbox" name="cash" checked> ${t("hd_tocash")} ${info(t("hd_tocash_p"))}</label>` : ""}
      <div class="tsum"><span id="tradetotal" class="muted"></span><button class="btn primary">${t("tm_do_" + m)}</button></div>
    </form>`;
}
// fill price and fee as the person types; fields they typed themselves are left alone
function tradeAuto(changedField) {
  const f = $('form[data-form="trade"]'); if (!f) return;
  const m = st.tmode || "buy", get = n => f.elements[n];
  const tk = get("t") ? get("t").value.trim().toUpperCase() : "CASH";
  if (get("t")) {
    const info2 = E.tickerInfo(tk), box = $("#clsbox");
    if (box) box.style.display = !tk || info2.known ? "none" : "";
    if (changedField === "t") { const px = prices()[tk] ?? st.profile.manualPx[tk]; if (px != null && !get("px").dataset.touched) get("px").value = +px.toFixed(4); }
  }
  const qty = +get("qty")?.value || 0, px = get("px") ? +get("px").value || 0 : 1;
  if (get("fee") && !get("fee").dataset.touched) {
    const coin = EXTRA[tk]?.coin || tk === "CASH" || E.noFee(tk);
    get("fee").value = qty && px && !coin ? E.orderFee(qty * px, qty, A().fees).toFixed(2) : "";
  }
  const fee = get("fee") ? +get("fee").value || 0 : 0, gross = qty * px;
  const tot = $("#tradetotal");
  if (tot) tot.textContent = gross ? (m === "sell" ? t("tt_get", { m: usd(gross - fee), f: usd(fee) }) : m === "buy" ? t("tt_pay", { m: usd(gross + fee), f: usd(fee) }) : usd(gross)) : "";
}
function nextSteps() {
  const a = A(), plan = E.buyPlan(P(), a, toUSD(a.monthly), pos().byClass, prices());
  const bought = plan.rows.filter(r => r.shares);
  if (!bought.length) return `<p class="muted small">${t("buy_noprice")}</p>`;
  return `<p class="muted small">${t("ov_next_p", { m: money(toUSD(a.monthly)) })}</p>
    <div class="chips">${bought.map(r => `<span class="chip2"><i class="dot" style="background:${SLEEVE[r.key].color}"></i><b>${realTicker(r.t)}</b> × ${r.shares}</span>`).join("")}</div>
    <p class="small muted">${t("buy_total")}: <b class="ink">${usd(plan.cost + plan.fee)}</b> · ${t("buy_fee")}: ${usd(plan.fee)}</p>
    <a class="btn small" href="#/buy">${t("ov_next_open")}</a>`;
}
const hero = (chart, side) => `<div class="hero"><div class="hero-chart">${chart}</div><div class="hero-side">${side}</div></div>`;
const myDonut = ps => donut(ps.rows.filter(r => r.value > 0).map(r => ({ label: r.t, sub: assetLabel(r.t, r.cls), w: r.w, color: SLEEVE[r.cls]?.color || "#4b5563" })), { small: true });
function kv(label, value, sub, cls = "") { return `<div class="kpi"><span>${label}</span><b class="${cls}">${value}</b>${sub ? `<em>${sub}</em>` : ""}</div>`; }

const PAGES = {
  overview() {
    const s = stats(), rp = E.riskProfile(A()), ps = pos(), a = A();
    const adv = ps.value ? E.advice(ps, P(), a, null) : null;
    return {
      intro: t("pi_overview"),
      sections: [
        { id: "mine", title: t("t_holdings"), span: "full", html: ps.value
          ? hero(myDonut(ps), `<div class="kpis two">${kv(t("hd_value"), money(ps.value))}${returnKpis(ps)}${kv(t("hd_drift"), pc(adv.drift, 0), t("hd_drift_p"))}</div>
             ${adv.items.slice(0, 2).map(i => `<p class="small warn">⚠ ${t(i.k, i.v)}</p>`).join("")}<a class="btn small ghost" href="#/holdings">${t("ov_open")}</a>`)
          : hero(donut(slices(), { small: true }), `<p class="muted small">${t("ov_add_p")}</p><a class="btn small primary" href="#/holdings">${t("ov_add")}</a>`) },
        { id: "next", title: t("ov_next"), html: nextSteps() },
        { id: "goal", title: t("ov_goal"), html: kpis(s) },
        { id: "go", title: t("ov_go"), span: "full", bare: true, html: `<div class="golinks">${["holdings", "buy", "forecast", "stress", "divers", "lib_etf", "portfolio", "profile"].map(x =>
          `<a href="#/${x}"><b>${x === "lib_etf" ? t("g_library") : t("t_" + x)}</b><span>${t("pd_" + x)}</span></a>`).join("")}</div>` },
        realityBad() && { id: "reality", title: t("rc_title"), cls: "warn-card", html: realityCard() },
      ].filter(Boolean),
    };
  },
  holdings() {
    const ps = pos(), a = A();
    const adv = E.advice(ps, P(), a, null);
    const diffRow = d => {
      const pp = Math.round(d.gap * 100);
      const act = Math.abs(pp) < 3 ? `<span class="up">${t("hd_ok")}</span>` : pp > 0 ? t("hd_add", { m: usd(d.usd, 0) }) : `<span class="warn">${t("hd_over")}</span>`;
      return `<tr><td><i class="dot" style="background:${SLEEVE[d.key]?.color}"></i> ${sleeveName(d.key)}</td><td class="r">${pc(d.now, 0)}</td><td class="r">${pc(d.target, 0)}</td><td class="r small">${act}</td></tr>`;
    };
    const has = ps.value > 0;
    return {
      intro: t("pi_holdings"),
      sections: [
        has && { id: "summary", title: t("hd_summary"), span: "full", html: hero(myDonut(ps), `<div class="kpis two">
          ${kv(t("hd_value"), money(ps.value), a.currency !== "USD" ? usd(ps.value, 0) : "")}${kv(t("hd_invested"), usd(ps.invested, 0))}
          ${returnKpis(ps)}${kv(t("hd_fees"), usd(ps.fees, 2))}</div>`) },
        { id: "add", title: t("hd_trade_t"), info: t("hd_form_p"), span: "full", html: tradeForm() },
        has && { id: "positions", title: t("hd_positions"), span: "full", html: posTable(ps) },
        has && { id: "vs", title: t("hd_vs"), info: t("hd_vs_note"), html: `<p class="muted small">${t("hd_drift")}: <b class="ink">${pc(adv.drift, 0)}</b></p>
          <div class="tblwrap"><table class="tbl"><thead><tr><th></th><th class="r">${t("hd_now")}</th><th class="r">${t("hd_target")}</th><th class="r">${t("hd_action")}</th></tr></thead><tbody>${adv.diffs.map(diffRow).join("")}</tbody></table></div>
          <a class="btn small" href="#/buy">${t("t_buy")}</a>` },
        has && { id: "advice", title: t("hd_advice"), html: `${adv.items.length ? adv.items.map(i => `<p class="small warn">⚠ ${t(i.k, i.v)}</p>`).join("") : `<p class="small up">✓ ${t("hd_advice_ok")}</p>`}
          <div class="btnrow"><a class="btn small ghost" href="#/stress">${t("t_stress")}</a><a class="btn small ghost" href="#/forecast">${t("t_forecast")}</a><a class="btn small ghost" href="#/divers">${t("t_divers")}</a></div>` },
        (st.profile.lots || []).length && { id: "history", title: t("hd_history"), span: "full", html: `<details><summary>${t("hd_history_open", { n: st.profile.lots.length })}</summary>${historyTable()}</details>` },
      ].filter(Boolean),
    };
  },
  portfolio() {
    return {
      intro: t("pi_portfolio"),
      sections: [
        { id: "alloc", title: t("ov_what"), span: "full", html: hero(donut(slices(), { small: true }), kpis(stats())) },
        { id: "funds", title: t("pf_funds"), span: "full", bare: true, html: `<div class="list">${E.weights(P()).map(x => fundCard(x)).join("")}</div>` },
      ],
    };
  },
  edit() {
    return {
      intro: t("edit_p"),
      sections: [
        { id: "count", title: t("ed_count"), info: t("ed_count_p"), span: "full", html: `<div class="countrow"><label class="inline">${t("ed_count_l")}
          <select data-act="maxfunds">${[0, 5, 6, 7, 8, 9, 10].map(n => `<option value="${n}" ${(A().maxFunds || 0) === n ? "selected" : ""}>${n ? n : t("ed_count_all")}</option>`).join("")}</select></label>
          <span class="muted small">${t("ed_count_now", { n: E.weights(P()).length })}</span></div>` },
        { id: "live", title: t("ed_result"), html: `<div id="live">${liveEdit()}</div>` },
        { id: "sliders", title: t("ed_weights"), html: `<div id="sliders">${MODEL_SLEEVES.map(s => sliderRow(s)).join("")}</div>
          <div class="totalrow"><span>${t("total")}: <b id="total">${num(E.rawTotal(P()))}%</b></span>
          <span class="btnrow"><button class="btn small" data-act="normalize">${t("normalize")}</button><button class="btn small ghost" data-act="resetmodel">${t("reset_model")}</button></span></div>` },
      ],
    };
  },
  buy() {
    const a = A();
    if (st.buyAmt == null) st.buyAmt = a.monthly;
    return {
      intro: t("buy_p"),
      sections: [
        { id: "plan", title: t("buy_plan_t"), html: `<div id="buyplan">${buyTable()}</div>` },
        { id: "settings", title: t("buy_settings"), html: `<label>${t("buy_amount")} (${a.currency})<input type="number" min="0" step="50" data-act="buyamt" value="${st.buyAmt}"></label>
          <label>${t("min_order")}<input type="number" min="1" step="10" data-bind="minOrder" value="${a.minOrder}"></label>
          <p class="hint">${t("min_order_p")}</p><details><summary>${t("broker_q")}: ${t("b_" + a.broker)}</summary>${brokerFields()}</details>` },
      ],
    };
  },
  forecast() {
    const a = A(), years = E.horizonYears(a), act = useActual(), mc = act ? mcRun(BP(), pos().value) : mcRun();
    const goal = a.hasGoal ? toUSD(a.goalAmount) : null;
    const b = mc.bands[years];
    return {
      intro: t("fc_p") + (act ? " " + t("fc_actual") : ""), head: basisSwitch(),
      sections: [
        { id: "chart", title: t("fc_chart"), span: "full", html: `<label class="check"><input type="checkbox" data-act="real" ${st.real ? "checked" : ""}> ${t("fc_real")}</label>
          ${fan(mc, { goal, fmt: v => money(v), years, startYear: E.THIS_YEAR, labels: { band: t("fc_band"), median: t("fc_median"), invested: t("fc_invested"), goal: t("fc_goal") } })}` },
        { id: "result", title: t("fc_result", { y: E.THIS_YEAR + years }), html: `<div class="kpis">${kv(t("fc_p10"), money(b.p10))}${kv(t("fc_median"), money(b.p50))}${kv(t("fc_p90"), money(b.p90))}</div>` },
        { id: "risk", title: t("fc_risk"), html: `<div class="kpis">${kv(t("fc_invested"), money(mc.invested(years)))}${goal ? kv(t("goal_prob"), Math.round(E.probAtLeast(mc.last, goal) * 100) + "%") : ""}${kv(t("fc_dd"), pc(mc.ddMedian, 0), t("fc_dd_bad") + ": " + pc(mc.ddBad, 0), "dn")}</div>` },
      ],
    };
  },
  stress() {
    const a = A(), act = useActual(), bp = BP();
    const amt = act ? Math.round(fromUSD(pos().value)) : (st.stressAmt ?? Math.max(1000, Math.round(a.capital)));
    const scs = E.scenarios(st.market);
    const row = sc => {
      const r = E.stressResult(bp, sc), mkt = sc.shocks.SPY;
      const w = Math.min(100, Math.abs(r.total) * 100 / 0.6);
      return `<div class="sc"><div class="sc-h"><b>${t(sc.key)}</b><span class="${r.total < 0 ? "dn" : "up"} big">${r.total > 0 ? "+" : ""}${pc(r.total, 1)}</span></div>
        <div class="sbar"><i class="${r.total < 0 ? "neg" : "pos"}" style="width:${w}%"></i></div>
        <div class="small"><b>${money(toUSD(amt) * r.total)}</b>${mkt != null ? `<span class="muted"> · ${t("st_market")}: ${pc(mkt, 0)}</span>` : ""}</div>
        <details><summary>${t("details")}</summary><p class="muted small">${sc.period ? sc.period + " · " : ""}${t(sc.key + "_n")}</p>
        ${r.assumed.length ? `<p class="hint">${t("st_assumed", { s: r.assumed.map(sleeveName).join(", ") })}</p>` : ""}</details></div>`;
    };
    const worst = scs.map(sc => ({ sc, r: E.stressResult(bp, sc) })).sort((x, y) => x.r.total - y.r.total)[0];
    return {
      intro: t("st_p"), head: basisSwitch(),
      sections: [
        { id: "summary", title: t("st_summary"), span: "full", html: `${act ? `<p>${t("st_on")}: <b>${money(pos().value)}</b></p>` : `<label class="inline">${t("st_on")} (${a.currency}) <input type="number" min="0" step="500" data-act="stressamt" value="${amt}"></label>`}
          ${worst ? `<p class="small">${t("st_worst", { s: t(worst.sc.key), p: pc(worst.r.total, 0), m: money(toUSD(amt) * worst.r.total) })}</p>` : ""}` },
        { id: "hist", title: t("st_hist"), span: "full", bare: true, html: `<div class="grid-cards">${scs.filter(x => x.kind === "hist").map(row).join("")}</div>` },
        { id: "hypo", title: t("st_hypo"), span: "full", bare: true, html: `<div class="grid-cards">${scs.filter(x => x.kind === "hypo").map(row).join("")}</div>` },
      ],
    };
  },
  divers() {
    const bp = BP(), ex = E.exposures(bp), s = stats(bp);
    const mk = (obj, pre) => bars(Object.entries(obj).filter(([, v]) => v > 0.001).sort((x, y) => y[1] - x[1]).map(([k, v]) => ({ label: t(pre + k) === pre + k ? k : t(pre + k), v })), v => pc(v, 0));
    return {
      intro: t("pi_divers"), head: basisSwitch(),
      sections: [
        { id: "score", title: t("dv_score"), html: `<div class="kpis">${kv(t("div_ratio"), s.divRatio.toFixed(2), t("div_ratio_p"))}${kv(t("eff_n"), s.effN.toFixed(1))}</div>` },
        { id: "warnings", title: t("warnings"), html: warnBox(bp) },
        { id: "kinds", title: t("dv_kinds"), html: mk(ex.kinds, "k_") },
        { id: "regions", title: t("dv_regions"), html: mk(ex.regions, "r_") },
        { id: "currencies", title: t("dv_currencies"), html: mk(ex.currencies, "c_") },
        { id: "sectors", title: t("dv_sectors"), html: mk(ex.sectors, "s_") },
      ],
    };
  },
  profile() {
    const a = A(), rp = E.riskProfile(a);
    const goal = a.hasGoal ? `${money(toUSD(a.goalAmount))} ${t("by_year", { y: a.goalYear })}` : `${t("no_goal")} · ${t("years", { n: a.horizon })}`;
    return {
      intro: t("pi_profile"),
      sections: [
        { id: "answers", title: t("pr_answers"), html: `<dl class="dl">
          <dt>${t("ob_goal_t")}</dt><dd>${goal}</dd><dt>${t("capital")}</dt><dd>${money(toUSD(a.capital))}</dd>
          <dt>${t("monthly")}</dt><dd>${money(toUSD(a.monthly))}</dd><dt>${t("exp_return")}</dt><dd>${a.expReturn}%</dd>
          <dt>${t("crypto_q")}</dt><dd>${a.crypto ? t("yes") : t("no")}</dd><dt>${t("share_q")}</dt><dd>${t(a.shareClass)}</dd>
          <dt>${t("broker_q")}</dt><dd>${t("b_" + a.broker)}</dd></dl><button class="btn" data-act="redo">${t("edit_answers")}</button>` },
        { id: "level", title: t("level"), html: `${levelBlock(rp)}
          <div class="seg five">${[1, 2, 3, 4, 5].map(l => `<button class="${l === rp.level ? "on" : ""}" data-act="level" data-v="${l}">${l}</button>`).join("")}</div>
          ${rp.caps.map(c => `<p class="small warn">${t(c)}</p>`).join("")}
          ${a.levelOverride ? `<p class="small muted">${t("override_note", { n: rp.natural })} <button class="link" data-act="level" data-v="0">${t("reset_level")}</button></p>` : ""}` },
        { id: "reality", title: t("rc_title"), cls: realityBad() ? "warn-card" : "", span: "full", html: realityCard() },
      ],
    };
  },
  lib_etf() {
    const m = st.market?.prices || {};
    const card = tk => {
      const f = FUNDS[tk] || EXTRA[tk], p = m[tk], y = f.y || tk;
      const ex = f.ex || (y.endsWith(".L") ? "LSE" : y.endsWith(".DE") ? "XETRA" : "US"), dom = f.dom || (/\.(L|DE)$/.test(y) ? "IE" : "US");
      return `<div class="card fund"><div class="sc-h"><b>${tk}</b>${f.type ? `<span class="tag">${t("type_" + f.type)}</span>` : ""}</div><div class="small">${esc(f.name)}</div>
        <div class="facts">${f.ter != null ? `<span>${t("ter")}: ${num(f.ter, 2)}%${t("per_year_short")}</span>` : ""}<span>${t("exchange")}: ${ex}</span><span>${t("dom_" + dom)}</span>
        ${p ? `<span>${t("price")}: ${p.px} ${p.cur}</span>${p.ret1y ? `<span>${t("ret1y")}: <b class="${p.ret1y < 0 ? "dn" : "up"}">${pc(p.ret1y, 1)}</b></span>` : ""}` : ""}</div></div>`;
    };
    const cats = [...MODEL_SLEEVES, SLEEVE.world, SLEEVE.energy, SLEEVE.tech];
    return {
      intro: t("fd_p") + (st.market ? " " + t("prices_as_of", { d: st.market.as_of }) : ""),
      sections: cats.map(s => {
        const tks = [...new Set([...s.options.flatMap(o => [o.acc, o.dist]), ...Object.keys(EXTRA).filter(k => EXTRA[k].cls === s.key && !EXTRA[k].coin)].filter(Boolean))].filter(k => FUNDS[k] || EXTRA[k]);
        const ret = s.ret ?? ASSUME[s.proxy]?.ret, vol = s.vol ?? ASSUME[s.proxy]?.vol;
        return { id: s.key, title: `<i class="dot" style="background:${s.color}"></i> ${sleeveName(s.key)}`, span: "full", bare: true,
          html: `<p class="muted small">${t("d_" + s.key)}</p><p class="small">${t("lib_expect", { r: pc(ret, 0), v: pc(vol * (s.beta || 1), 0) })}</p>
            ${s.options.some(o => o.noAccNote) ? `<p class="hint">ⓘ ${t("no_acc", { t: "VXUS" })}</p>` : ""}<div class="grid-cards">${tks.map(card).join("")}</div>` };
      }),
    };
  },
  lib_stocks() {
    const m = st.market?.prices || {};
    const stocks = Object.keys(EXTRA).filter(k => EXTRA[k].cls === "stock_us");
    return {
      intro: t("ls_p"),
      sections: [
        { id: "when", title: t("ls_when_t"), html: `<p class="small">${t("ls_when")}</p>` },
        { id: "yield", title: t("ls_yield_t"), cls: "", html: `<table class="tbl promise"><thead><tr><th></th><th class="r">${t("ls_hist")}</th><th class="r">${t("ls_real")}</th></tr></thead><tbody>
            <tr><td>${t("ls_one")}</td><td class="r">${t("ls_one_h")}</td><td class="r"><b>${t("ls_one_r")}</b></td></tr>
            <tr><td>${t("ls_index")}</td><td class="r">~10%</td><td class="r"><b>~7%</b></td></tr></tbody></table><p class="hint">${t("ls_note")}</p>` },
        { id: "list", title: t("ls_list"), span: "full", bare: true, html: `<div class="grid-cards">${stocks.map(tk => { const p = m[tk]; return `<div class="card fund"><div class="sc-h"><b>${tk}</b><span class="tag">${t("al_stock")}</span></div><div class="small">${esc(EXTRA[tk].name)}</div>
            <div class="facts">${p ? `<span>${t("price")}: $${p.px}</span>${p.ret1y ? `<span>${t("ret1y")}: <b class="${p.ret1y < 0 ? "dn" : "up"}">${pc(p.ret1y, 1)}</b></span>` : ""}` : ""}<span>${t("ls_alt")}: VUAA / SPYM</span></div></div>`; }).join("")}</div>` },
      ],
    };
  },
  lib_ovdp() { return { intro: t("lo_p"), sections: LIB.ovdp(st.market).filter(Boolean) }; },
  lib_bonds() { return { intro: t("lb_p"), sections: LIB.bonds() }; },
  lib_inzhur() { return { intro: t("li_p"), sections: LIB.inzhur(st.market).filter(Boolean) }; },
  learn() {
    return {
      intro: "",
      sections: [
        { id: "how", title: t("ln_title"), span: "full", cls: "prose", html: [1, 2, 3, 4, 5, 6, 7].map(i => `<h4>${t("ln_" + i + "t")}</h4><p>${t("ln_" + i + "p")}</p>`).join("") },
        { id: "disc", title: t("ln_disc"), span: "full", cls: "prose", html: `<p>${t("disclaimer")}</p>` },
      ],
    };
  },
  account() {
    return {
      intro: "",
      sections: [
        { id: "user", title: t("ac_user"), html: `${st.user ? `<p>${t("ac_email")} <b>${esc(st.user.email)}</b></p>` : `<p>${t("ac_demo")}</p>${S.configured ? `<button class="btn primary" data-act="leave-demo">${t("ac_demo_signup")}</button>` : ""}`}
          <div class="btnrow"><button class="btn" data-act="redo">${t("ac_redo")}</button><button class="btn ghost" data-act="export">${t("ac_export")}</button>
            <label class="btn ghost filebtn">${t("ac_import")}<input type="file" accept="application/json,.json" data-act="import" hidden></label></div>
          <p class="hint">${t("ac_import_p")}</p>
          ${st.user ? `<div class="btnrow"><button class="btn ghost" data-act="signout">${t("signout")}</button><button class="btn danger" data-act="delete">${t("ac_delete")}</button></div>` : ""}` },
        st.user && { id: "security", title: t("ac_2fa"), html: `<div id="mfa-card">${t("loading")}</div>` },
        st.user && { id: "password", title: t("ac_password"), html: `<form data-form="changepw" class="stack"><label>${t("new_password")}<input type="password" name="password" minlength="8" required autocomplete="new-password"></label><button class="btn">${t("set_password")}</button></form>` },
        { id: "install", title: t("ac_install"), html: `<p class="small muted">${t("ac_install_p")}</p>${st.installEvt ? `<button class="btn" data-act="install">${t("ac_install")}</button>` : ""}` },
      ].filter(Boolean),
    };
  },
};

function levelBar(l) { return `<div class="lbar">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= l ? "on" : ""}"></i>`).join("")}</div>`; }

function fundCard(x) {
  const s = x.sleeve, ps = P().sleeves[x.key], opt = s.options[ps.opt || 0], used = E.fundOf(x.key, ps, A().shareClass);
  const f = FUNDS[used] || EXTRA[used], pr = st.market?.prices?.[used];
  const pair = `<span class="pair"><span class="${opt.acc === used ? "on" : ""}">${opt.acc || "—"}</span> / <span class="${opt.dist === used ? "on" : ""}">${opt.dist || "—"}</span></span>`;
  const notes = [opt.noAccNote ? t("no_acc", { t: opt.dist }) : "", opt.noPayout ? t("no_payout") : "", opt.eur ? t("eur_note") : "", opt.devOnly ? t("dev_note") : ""].filter(Boolean);
  return `<div class="card fundrow"><div class="fr-l"><i class="dot big" style="background:${s.color}"></i><div>
    <div class="fr-h"><b>${sleeveName(x.key)}</b><span class="w">${pc(x.w, 0)}</span></div>
    <div class="small">${t("pair")}: ${pair} · ${t("using")} <b>${used}</b> — ${esc(f?.name || "")}</div>
    <p class="small muted">${t("d_" + x.key)}</p>${notes.map(n => `<p class="hint">ⓘ ${n}</p>`).join("")}
    <div class="facts"><span>${t("ter")}: ${num(f?.ter ?? 0, 2)}%${t("per_year_short")}</span><span>${t("exchange")}: ${f?.ex}</span>${pr ? `<span>${t("price")}: ${pr.px} ${pr.cur}</span>` : ""}</div></div></div></div>`;
}

function sliderRow(s) {
  const ps = P().sleeves[s.key];
  const max = s.key === "crypto" ? CRYPTO_CAP : 100;
  return `<div class="srow ${ps.on ? "" : "off"}" data-row="${s.key}">
    <label class="sw"><input type="checkbox" data-act="toggle" data-k="${s.key}" ${ps.on ? "checked" : ""}><i class="dot" style="background:${s.color}"></i>${sleeveName(s.key)}</label>
    <input type="range" min="0" max="${max}" step="1" value="${ps.w}" data-slide="${s.key}" ${ps.on ? "" : "disabled"}>
    <b class="sv" data-sv="${s.key}">${ps.w}%</b>
    <select data-swap="${s.key}" ${ps.on ? "" : "disabled"} title="${t("swap")}">${s.options.map((o, i) => `<option value="${i}" ${i === (ps.opt || 0) ? "selected" : ""}>${o.acc || "—"} / ${o.dist || "—"}</option>`).join("")}</select>
  </div>`;
}
function liveEdit() {
  const s = stats();
  return `${donut(slices(), { small: true })}${kpis(s)}
    <div class="kpis"><div class="kpi"><span>${t("div_ratio")}</span><b>${s.divRatio.toFixed(2)}</b></div><div class="kpi"><span>${t("eff_n")}</span><b>${s.effN.toFixed(1)}</b></div></div>${warnBox()}`;
}
function warnBox(p = P()) {
  const ws = E.warnings(p, A(), stats(p));
  return `<div class="warnbox"><h4>${t("warnings")}</h4>${ws.length ? ws.map(w => {
    const v = { ...w.v };
    if (w.k === "w_single") v.s = sleeveName(v.s);
    if (w.k === "w_sector") v.s = t("s_" + v.s);
    return `<p class="warn small">⚠ ${t(w.k, v)}</p>`;
  }).join("") : `<p class="up small">✓ ${t("no_warnings")}</p>`}</div>`;
}
// Buying prices: market prices, plus Inzhur's buy prices and the best-yield OVDP on sale (from the daily snapshot).
function ovdpPick() {
  const now = Date.now(), list = (st.market?.ua?.ovdp || []).filter(b => b.ytm && b.buyUSD);
  const ok = list.filter(b => { const d = (new Date(b.mat) - now) / 864e5; return d > 90 && d < 920; });
  return (ok.length ? ok : list).sort((x, y) => y.ytm - x.ytm)[0] || null;
}
function buyPrices() {
  const pr = prices();
  for (const [tk, f] of Object.entries(st.market?.ua?.funds || {})) if (f.buyUSD) pr[tk] = f.buyUSD;
  const b = ovdpPick(); if (b) pr.OVDP = b.buyUSD;
  return pr;
}
const realTicker = tk => tk === "OVDP" ? ovdpPick()?.isin || tk : tk;
function buyTable() {
  const a = A(), pr = buyPrices();
  const plan = E.buyPlan(P(), a, toUSD(st.buyAmt), pos().byClass, pr);
  const noPrice = plan.rows.some(r => !r.price);
  const bought = plan.rows.filter(r => r.shares);
  return `<div class="buylist">${bought.map(r => `<div class="buyrow"><div><i class="dot" style="background:${SLEEVE[r.key].color}"></i><b>${r.t}</b>
      <div class="muted small">${sleeveName(r.key)} · ${pc(r.w, 0)}</div></div>
      <div class="r"><b>${r.shares} × ${usd(r.price)}</b><div class="muted small">${E.noFee(r.t) ? `${usd(r.cost)} · ${t("buy_in_inzhur")}` : `${usd(r.cost)} + ${t("buy_fee").toLowerCase()} ${usd(r.fee)}`}</div></div></div>`).join("") || `<p class="muted">—</p>`}</div>
    <div class="buysum"><span>${t("buy_total")}</span><b>${usd(plan.cost + plan.fee)}</b></div>
    <div class="buysum muted"><span>${t("buy_left")}</span><span>${usd(plan.left)}</span></div>
    <p class="small ${plan.feePct > 0.01 ? "warn" : "muted"}">${t("buy_fee_pct", { p: num(plan.feePct * 100, 2) })}.${plan.feePct > 0.01 ? " " + t("buy_fee_high") : ""}</p>
    ${plan.skipped.length ? `<p class="hint">${t("buy_skipped", { t: plan.skipped.map(realTicker).join(", ") })}</p>` : ""}
    ${plan.tooExpensive.length ? `<p class="hint">${t("buy_expensive", { t: plan.tooExpensive.join(", ") })}</p>` : ""}
    ${noPrice ? `<p class="hint warn">${t("buy_noprice")}</p>` : ""}
    ${st.market ? `<p class="hint">${t("prices_as_of", { d: st.market.as_of })}${a.currency !== "USD" && st.market.fx?.[a.currency] ? " · " + t("fx_note", { r: num(st.market.fx[a.currency], 2), c: a.currency }) : ""}</p>` : ""}
    ${plan.cost ? `<button class="btn" data-act="record">${t("buy_record")}</button>` : ""}`;
}

async function paintMfa() {
  const el = $("#mfa-card"); if (!el) return;
  try {
    if (st.enroll) {
      el.innerHTML = `<p class="small">${t("ac_2fa_scan")}</p>
        <div class="qr"><img alt="QR" src="${esc(qrSrc(st.enroll.totp.qr_code))}"></div>
        <p class="small muted">${t("ac_secret")}: <code>${esc(st.enroll.totp.secret)}</code></p>
        <form data-form="enroll" class="stack"><label>${t("ac_2fa_enter")}<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required class="code"></label>
        <div class="btnrow"><button class="btn primary">${t("verify")}</button><button type="button" class="btn ghost" data-act="enroll-cancel">${t("cancel")}</button></div></form>`;
      return;
    }
    const f = await S.totpFactors();
    el.innerHTML = `<p class="small ${f.length ? "up" : "warn"}">${f.length ? t("ac_2fa_on") : t("ac_2fa_off")}</p>
      ${f.length ? `<button class="btn ghost" data-act="unenroll" data-v="${f[0].id}">${t("ac_2fa_disable")}</button>` : `<button class="btn primary" data-act="enroll">${t("ac_2fa_enable")}</button>`}`;
  } catch (e) { el.innerHTML = `<p class="dn small">${esc(e.message)}</p>`; }
}

// ---------- events ----------
function setAnswer(k, v) {
  const a = A();
  if (k === "accepted") { st.profile.accepted = v; return; }
  if (["goalAmount", "goalYear", "capital", "monthly", "expReturn", "horizon", "minOrder"].includes(k)) v = Math.max(0, +v || 0);
  if (k === "broker") { a.fees = { ...BROKERS[v] }; }
  a[k] = v;
}

app.addEventListener("click", async e => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const act = b.dataset.act, v = b.dataset.v;
  if (["toggle", "real"].includes(act)) return; // handled on change
  st.err = null; st.msg = null;
  try {
    if (act === "lang") { setLang(v); if (st.saveState) st.saveState = ""; draw(); if (st.view === "app" && curTab() === "account") paintMfa(); return; }
    if (act === "authmode") { st.authMode = v; draw(); return; }
    if (act === "demo") { localStorage.setItem("pb_demo", "1"); st.demo = true; st.user = null; await openProfile(); return; }
    if (act === "leave-demo") { localStorage.removeItem("pb_demo"); st.demo = false; st.view = "auth"; st.authMode = "signup"; draw(); return; }
    if (act === "signout") { if (S.sb) await S.sb.auth.signOut(); st.user = null; st.profile = null; st.demo = false; localStorage.removeItem("pb_demo"); st.view = "auth"; location.hash = ""; draw(); return; }
    if (act === "set") { setAnswer(b.dataset.k, v === "true" ? true : v === "false" ? false : v); draw(); return; }
    if (act === "risk") { A().risk[b.dataset.q] = +v; draw(); return; }
    if (act === "ob") {
      const nx = st.ob + (+v);
      if (nx >= OB_STEPS.length) {
        A().levelOverride = null; rebuild(); st.profile.onboarded = true; st.view = "app"; location.hash = "#/overview"; changed(); return;
      }
      st.ob = Math.max(0, nx); draw(); window.scrollTo(0, 0); return;
    }
    if (act === "ob-cancel") { st.view = "app"; draw(); return; }
    if (act === "redo") { st.view = "onboard"; st.ob = 1; draw(); return; }
    if (act === "level") { A().levelOverride = +v || null; rebuild(); changed(); return; }
    if (act === "fix") {
      const a = A(), k = b.dataset.k;
      if (k === "expect") a.expReturn = +v;
      if (k === "level") { a.levelOverride = +v; rebuild(); }
      if (k === "monthly") a.monthly = +v;
      if (k === "year") a.goalYear = +v;
      if (k === "goal") a.goalAmount = +v;
      changed(); return;
    }
    if (act === "normalize") {
      const tot = E.rawTotal(P()); if (!tot) return;
      const keys = SLEEVES.filter(s => P().sleeves[s.key].on).map(s => s.key);
      let sum = 0; keys.forEach(k => { P().sleeves[k].w = Math.round(P().sleeves[k].w * 100 / tot); sum += P().sleeves[k].w; });
      const big = keys.sort((x, y) => P().sleeves[y].w - P().sleeves[x].w)[0]; if (big) P().sleeves[big].w += 100 - sum;
      P().edited = true; changed(); return;
    }
    if (act === "tmode") { st.tmode = v; st.tprefill = ""; draw(); return; }
    if (act === "tquick") {
      st.tmode = b.dataset.m; st.tprefill = v || ""; draw();
      const f = $('form[data-form="trade"]'); if (f) { f.scrollIntoView({ block: "center", behavior: "smooth" }); tradeAuto("t"); (f.elements.qty)?.focus(); }
      return;
    }
    if (act === "showall") { if (st.profile.view?.hidden) delete st.profile.view.hidden[v]; changed(); return; }
    if (act === "basis") { st.basis = v; draw(); return; }
    if (act === "dellot") { if (!confirm(t("hd_del_q"))) return; st.profile.lots = st.profile.lots.filter(l => l.id !== v); changed(); return; }
    if (act === "resetmodel") { rebuild(); changed(); return; }
    if (act === "record") {
      const plan = E.buyPlan(P(), A(), toUSD(st.buyAmt), pos().byClass, buyPrices());
      const today = new Date().toISOString().slice(0, 10);
      for (const r of plan.rows) if (r.shares) st.profile.lots.push({ id: lotId(), t: realTicker(r.t), qty: r.shares, px: +r.price.toFixed(4), fee: +r.fee.toFixed(2), date: today });
      st.msg = t("buy_recorded"); changed(); return;
    }
    if (act === "export") {
      const blob = new Blob([JSON.stringify(st.profile, null, 2)], { type: "application/json" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "portfolio-builder.json"; a.click(); return;
    }
    if (act === "delete") {
      if (!confirm(t("ac_delete_q"))) return;
      await S.deleteProfile(st.user); st.profile = newProfile(); st.msg = t("ac_deleted"); st.view = "onboard"; st.ob = 0; draw(); return;
    }
    if (act === "install") { st.installEvt?.prompt(); return; }
    if (act === "enroll") { st.enroll = await S.enrollTotp(); paintMfa(); return; }
    if (act === "enroll-cancel") { if (st.enroll) await S.unenrollTotp(st.enroll.id).catch(() => {}); st.enroll = null; paintMfa(); return; }
    if (act === "unenroll") { await S.unenrollTotp(v); st.msg = t("ac_2fa_removed"); draw(); paintMfa(); return; }
  } catch (err) { console.error(err); st.err = err.message || String(err); draw(); if (st.view === "app" && curTab() === "account") paintMfa(); }
});

app.addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target, kind = f.dataset.form, d = Object.fromEntries(new FormData(f));
  st.err = null; st.msg = null;
  const btn = f.querySelector("button:not([type=button])"); if (btn) btn.disabled = true;
  try {
    if (kind === "signin") {
      const { data, error } = await S.sb.auth.signInWithPassword({ email: d.email.trim(), password: d.password });
      if (error) throw error;
      st.user = data.user; st.demo = false; localStorage.removeItem("pb_demo"); await afterLogin(); return;
    }
    if (kind === "signup") {
      if (d.password !== d.password2) throw new Error(t("pw_mismatch"));
      const { data, error } = await S.sb.auth.signUp({ email: d.email.trim(), password: d.password, options: { emailRedirectTo: location.origin + location.pathname } });
      if (error) throw error;
      if (!data.session) { st.msg = t("check_email"); st.authMode = "signin"; draw(); return; }
      st.user = data.user; st.demo = false; localStorage.removeItem("pb_demo");
      // carry over a demo portfolio, if one was built on this device
      const local = await S.loadProfile(null);
      await openProfile();
      if (local?.onboarded && !st.profile.onboarded) { st.profile = local; st.view = "app"; changed(); }
      return;
    }
    if (kind === "forgot") {
      const { error } = await S.sb.auth.resetPasswordForEmail(d.email.trim(), { redirectTo: location.origin + location.pathname });
      if (error) throw error;
      st.msg = t("reset_sent"); st.authMode = "signin"; draw(); return;
    }
    if (kind === "recover" || kind === "changepw") {
      const { error } = await S.sb.auth.updateUser({ password: d.password });
      if (error) throw error;
      st.msg = t("password_saved");
      if (kind === "recover") { history.replaceState(null, "", location.pathname); st.user = await S.currentUser(); if (st.user) await afterLogin(); else { st.view = "auth"; draw(); } }
      else draw();
      return;
    }
    if (kind === "mfa") {
      const fs = await S.totpFactors();
      try { await S.verifyTotp(fs[0].id, d.code.trim()); } catch { throw new Error(t("bad_code")); }
      await openProfile(); return;
    }
    if (kind === "enroll") {
      try { await S.verifyTotp(st.enroll.id, d.code.trim()); } catch { throw new Error(t("bad_code")); }
      st.enroll = null; st.msg = t("ac_2fa_done"); draw(); paintMfa(); return;
    }
    if (kind === "trade") {
      const m = st.tmode || "buy", date = d.date || new Date().toISOString().slice(0, 10), qty = +d.qty;
      if (!(qty > 0)) return;
      if (m === "deposit" || m === "withdraw") {
        st.profile.lots.push({ id: lotId(), t: "CASH", qty: m === "deposit" ? qty : -qty, px: 1, fee: null, date });
        st.msg = t(m === "deposit" ? "tm_done_deposit" : "tm_done_withdraw", { m: usd(qty) });
      } else {
        const tk = (d.t || "").trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, "");
        const px = d.px === "" ? null : +d.px, fee = d.fee === "" ? null : +d.fee;
        if (!tk) return;
        if (m === "sell") {
          const held = pos().rows.find(r => r.t === tk)?.qty || 0;
          if (qty > held + 1e-9) throw new Error(t("tm_too_much", { t: tk, n: num(held, 4) }));
          if (px == null) throw new Error(t("tm_need_px"));
          st.profile.lots.push({ id: lotId(), t: tk, qty: -qty, px, fee, date });
          if (d.cash) st.profile.lots.push({ id: lotId(), t: "CASH", qty: +(qty * px - (fee || 0)).toFixed(2), px: 1, fee: null, date, note: tk });
          st.msg = t("tm_done_sell", { t: tk });
        } else {
          const info2 = E.tickerInfo(tk);
          st.profile.lots.push({ id: lotId(), t: tk, qty, px, fee, date, cls: info2.cls ? undefined : d.cls });
          if (d.cash && px != null) st.profile.lots.push({ id: lotId(), t: "CASH", qty: -(+(qty * px + (fee || 0)).toFixed(2)), px: 1, fee: null, date, note: tk });
          st.msg = cashUSD() < -0.005 ? t("hd_cash_neg") : t("hd_added", { t: tk });
        }
      }
      st.tprefill = ""; changed(); return;
    }
  } catch (err) {
    st.err = err.message || String(err);
    if (st.view === "app") { draw(); if (curTab() === "account") paintMfa(); } else draw();
  } finally { if (btn) btn.disabled = false; }
});

// live inputs
app.addEventListener("input", e => {
  const el = e.target;
  if (el.dataset.bind) {
    const k = el.dataset.bind;
    if (el.type === "checkbox") { setAnswer(k, el.checked); draw(); return; }
    if (el.tagName === "SELECT") return;
    setAnswer(k, el.value);
    const out = $(`[data-out="${k}"]`);
    if (out) out.textContent = k === "horizon" ? t("years", { n: el.value }) : el.value + "%";
    if (st.view === "app") { changed(false); if (k === "minOrder") repaintBuy(); }
    return;
  }
  if (el.dataset.fee) { A().fees[el.dataset.fee] = Math.max(0, +el.value || 0); A().broker = A().broker === "custom" ? "custom" : A().broker; if (st.view === "app") { changed(false); repaintBuy(); } return; }
  if (el.dataset.slide) {
    const k = el.dataset.slide; P().sleeves[k].w = +el.value; P().edited = true;
    $(`[data-sv="${k}"]`).textContent = el.value + "%";
    $("#total").textContent = num(E.rawTotal(P())) + "%";
    $("#live").innerHTML = liveEdit();
    changed(false); return;
  }
  if (el.dataset.act === "buyamt") { st.buyAmt = Math.max(0, +el.value || 0); repaintBuy(); return; }
  if (el.dataset.act === "stressamt") { st.stressAmt = Math.max(0, +el.value || 0); clearTimeout(st._sa); st._sa = setTimeout(() => { draw(); const i = $('[data-act="stressamt"]'); if (i) { i.focus(); i.setSelectionRange?.(99, 99); } }, 500); return; }
  if (el.dataset.calc) { recalc(el.closest("[data-calcbox]")); return; }
  if (el.dataset.mpx) { const v = el.value === "" ? null : Math.max(0, +el.value); if (v == null) delete st.profile.manualPx[el.dataset.mpx]; else st.profile.manualPx[el.dataset.mpx] = v; changed(false); return; }
  if (el.dataset.tf) { if (el.dataset.tf === "px" || el.dataset.tf === "fee") el.dataset.touched = "1"; tradeAuto(el.dataset.tf); return; }
  if (el.dataset.act === "tkin") { const info = E.tickerInfo(el.value.trim().toUpperCase()); const box = $("#clsbox"); if (box) { box.style.display = info.known ? "none" : ""; } return; }
});
// Import purchases from a JSON file: {lots:[{t, qty, px, fee, date, cls}], manualPx:{T: usd}} or a full exported profile.
async function importFile(file) {
  st.err = null; st.msg = null;
  try {
    const d = JSON.parse(await file.text());
    const lots = Array.isArray(d.lots) ? d.lots : [];
    const clean = lots.map(l => ({
      id: lotId(), t: String(l.t || "").toUpperCase().replace(/[^A-Z0-9.\-]/g, "").slice(0, 20), qty: +l.qty,
      px: l.px == null || l.px === "" ? null : +l.px, fee: l.fee == null || l.fee === "" ? null : +l.fee,
      date: typeof l.date === "string" ? l.date.slice(0, 10) : null, cls: SLEEVE[l.cls] ? l.cls : undefined,
    })).filter(l => l.t && Number.isFinite(l.qty) && (l.qty > 0 || (l.t === "CASH" && l.qty < 0)));
    if (!clean.length) throw new Error(t("imp_empty"));
    const replace = st.profile.lots.length ? confirm(t("imp_replace_q", { n: st.profile.lots.length })) : true;
    st.profile.lots = replace ? clean : [...st.profile.lots, ...clean];
    for (const [k, v] of Object.entries(d.manualPx || {})) if (+v > 0) st.profile.manualPx[String(k).toUpperCase()] = +v;
    st.msg = t("imp_done", { n: clean.length }); location.hash = "#/holdings"; changed();
  } catch (e) { st.err = t("imp_fail") + " " + (e.message || ""); draw(); }
}
function repaintBuy() { const b = $("#buyplan"); if (b) b.innerHTML = buyTable(); }

app.addEventListener("change", e => {
  const el = e.target;
  if (el.dataset.bind && el.tagName === "SELECT") { setAnswer(el.dataset.bind, el.value); if (st.view === "app") { if (el.dataset.bind === "currency") st.buyAmt = null; changed(); } else draw(); return; }
  if (el.dataset.sec) {
    const [tab, id] = el.dataset.sec.split(":");
    st.profile.view ||= {}; st.profile.view.hidden ||= {};
    const h = new Set(st.profile.view.hidden[tab] || []);
    el.checked ? h.delete(id) : h.add(id);
    st.profile.view.hidden[tab] = [...h];
    changed(false);
    const sec = $(`section[data-id="${id}"]`);
    if (sec) sec.style.display = el.checked ? "" : "none"; else draw();
    return;
  }
  if (el.dataset.act === "maxfunds") {
    A().maxFunds = +el.value;
    if (A().maxFunds) E.limitFunds(P(), A().maxFunds, heldByClass()); else rebuild();
    changed(); return;
  }
  if (el.dataset.act === "toggle") {
    const ps = P().sleeves[el.dataset.k]; ps.on = el.checked;
    if (ps.on && !ps.w) ps.w = el.dataset.k === "crypto" ? 3 : 5;
    P().edited = true; changed(); return;
  }
  if (el.dataset.swap) { P().sleeves[el.dataset.swap].opt = +el.value; P().edited = true; changed(); return; }
  if (el.dataset.act === "import" && el.files?.[0]) { importFile(el.files[0]); el.value = ""; return; }
  if (el.dataset.act === "real") { st.real = el.checked; draw(); return; }
  if (el.dataset.mpx) { draw(); return; }
  if (el.dataset.setcls) { for (const l of st.profile.lots) if (l.t === el.dataset.setcls) l.cls = el.value; changed(); return; }
});

document.addEventListener("click", e => { for (const d of document.querySelectorAll("details.viewmenu[open]")) if (!d.contains(e.target)) d.open = false; });
// fill the account tab's 2FA block whenever it is (re)drawn
new MutationObserver(() => { const c = $("#mfa-card"); if (c && !c.dataset.busy && c.textContent === t("loading")) { c.dataset.busy = "1"; paintMfa(); } }).observe(app, { childList: true });

if ("serviceWorker" in navigator && location.protocol === "https:") {
  // when a new version of the site is installed, reload once so nobody keeps looking at the old one
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController && !window._reloaded) { window._reloaded = true; location.reload(); } });
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => r.update()).catch(() => {});
}
boot();
