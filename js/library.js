// "Library": reference pages about asset types. Facts are dated and sourced; returns are split into
// "what is promised / reported" and "what is realistic to plan on". Educational, not advice.
import { getLang } from "./i18n.js";

const L = () => getLang() === "en" ? "en" : "uk";
const link = (href, text) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
const sources = list => `<p class="hint">${L() === "uk" ? "Джерела" : "Sources"}: ${list.map(([h, t]) => link(h, t)).join(" · ")}</p>`;

// Live calculators: inputs carry data-calc="<id>", the result goes into [data-calc-out="<id>"].
export const CALCS = {
  ovdp(v) {   // UAH yield and expected hryvnia devaluation → realistic USD yield
    const r = (1 + v.y / 100) / (1 + v.d / 100) - 1;
    return { main: (r * 100).toFixed(1) + "%", note: L() === "uk" ? `у доларах на рік: (1 + ${v.y}%) / (1 + ${v.d}%) − 1` : `in USD per year: (1 + ${v.y}%) / (1 + ${v.d}%) − 1` };
  },
  bond(v) {   // coupon − expected default loss − round-trip fees spread over the holding period
    const fee = v.fee / Math.max(v.years, 0.25);
    const r = v.c - v.loss - fee;
    return { main: r.toFixed(1) + "%", note: L() === "uk" ? `${v.c}% купон − ${v.loss}% очікувані втрати від дефолтів − ${fee.toFixed(2)}% комісії на рік` : `${v.c}% coupon − ${v.loss}% expected default losses − ${fee.toFixed(2)}% fees per year` };
  },
  inzhur(v) { // dividend yield in UAH, rent/NAV growth in UAH, devaluation → USD
    const uah = v.div / 100 + v.g / 100;
    const r = (1 + uah) / (1 + v.d / 100) - 1 - v.cost / 100;
    return { main: (r * 100).toFixed(1) + "%", note: L() === "uk" ? `(1 + ${v.div}% дивіденди + ${v.g}% ріст вартості) / (1 + ${v.d}% девальвація) − 1 − ${v.cost}% спред/витрати` : `(1 + ${v.div}% dividends + ${v.g}% value growth) / (1 + ${v.d}% devaluation) − 1 − ${v.cost}% spread/costs` };
  },
};
export function calcBox(id, fields) {
  const vals = Object.fromEntries(fields.map(f => [f.k, f.v]));
  const res = CALCS[id](vals);
  return `<div class="calc" data-calcbox="${id}"><div class="calc-in">${fields.map(f => `<label>${f.label}<input type="number" step="${f.step || 0.1}" data-calc="${id}" data-k="${f.k}" value="${f.v}"></label>`).join("")}</div>
    <div class="calc-out"><span>${L() === "uk" ? "Реалістично" : "Realistic"}</span><b data-calc-out="${id}">${res.main}</b><em data-calc-note="${id}">${res.note}</em></div></div>`;
}
export function recalc(box) {
  const id = box.dataset.calcbox, v = {};
  for (const i of box.querySelectorAll("input[data-calc]")) v[i.dataset.k] = +i.value || 0;
  const r = CALCS[id](v);
  box.querySelector("[data-calc-out]").textContent = r.main;
  box.querySelector("[data-calc-note]").textContent = r.note;
}
const promise = (rows) => `<table class="tbl promise"><thead><tr><th></th><th class="r">${L() === "uk" ? "Обіцяють / звітують" : "Promised / reported"}</th><th class="r">${L() === "uk" ? "Реалістично" : "Realistic"}</th></tr></thead>
  <tbody>${rows.map(r => `<tr><td>${r[0]}</td><td class="r">${r[1]}</td><td class="r"><b>${r[2]}</b></td></tr>`).join("")}</tbody></table>`;

// Live tables from the daily snapshot (data/market.json → ua), filled from the public Inzhur site.
const n2 = v => v == null ? "—" : Number(v).toLocaleString(L() === "uk" ? "uk-UA" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = s => s ? s.slice(8, 10) + "." + s.slice(5, 7) + "." + s.slice(0, 4) : "";
function liveOvdp(m) {
  const uk = L() === "uk", ua = m?.ua, list = ua?.ovdp || [];
  if (!list.length) return null;
  return { id: "live", title: uk ? `Ставки сьогодні в Inzhur · ${dmy(ua.as_of)}` : `Today's rates in Inzhur · ${dmy(ua.as_of)}`, span: "full", html: `<div class="tblwrap"><table class="tbl">
    <thead><tr><th>ISIN</th><th>${uk ? "Погашення" : "Maturity"}</th><th class="r">${uk ? "Дохідність" : "Yield"}</th><th class="r">${uk ? "Ціна, ₴" : "Price, UAH"}</th></tr></thead><tbody>
    ${list.map(b => `<tr><td>${b.isin}</td><td>${dmy(b.mat)}</td><td class="r"><b>${b.ytm != null ? n2(b.ytm) + "%" : "—"}</b></td><td class="r">${n2(b.buy)}</td></tr>`).join("")}</tbody></table></div>
    <p class="hint">${uk ? "Оновлюється щодня автоматично з" : "Updated daily from"} ${link(ua.src, "inzhur.reit")}. ${uk ? "Дохідність — у гривні, до погашення, без податку." : "Yield in UAH to maturity, tax-free."}</p>` };
}
function liveFunds(m) {
  const uk = L() === "uk", ua = m?.ua, f = ua?.funds || {};
  if (!Object.keys(f).length) return null;
  const names = { "INZHUR-REIT": "Inzhur REIT", "INZHUR-ENERGY": "Inzhur Energy", "INZHUR-MILTECH": "Inzhur MilTech" };
  const promised = { "INZHUR-REIT": "9,5% USD", "INZHUR-ENERGY": "15% USD", "INZHUR-MILTECH": "25–29% UAH" };
  const real = { "INZHUR-REIT": "6–8% USD", "INZHUR-ENERGY": "8–10% USD", "INZHUR-MILTECH": "≈ 10–14% USD" };
  return { id: "live", title: uk ? `Ціни сьогодні · ${dmy(ua.as_of)}` : `Prices today · ${dmy(ua.as_of)}`, span: "full", html: `<div class="tblwrap"><table class="tbl">
    <thead><tr><th>${uk ? "Фонд" : "Fund"}</th><th class="r">${uk ? "Купівля, ₴" : "Buy, UAH"}</th><th class="r">${uk ? "Викуп, ₴" : "Sell, UAH"}</th><th class="r">${uk ? "Обіцяють" : "Promised"}</th><th class="r">${uk ? "Реально" : "Realistic"}</th></tr></thead><tbody>
    ${Object.entries(f).map(([k, v]) => `<tr><td>${names[k] || k}</td><td class="r">${n2(v.buy)}</td><td class="r">${n2(v.sell)}</td><td class="r">${promised[k] || ""}</td><td class="r"><b>${real[k] || ""}</b></td></tr>`).join("")}</tbody></table></div>
    <p class="hint">${uk ? "Ціни оновлюються щодня автоматично з" : "Prices update daily from"} ${link(ua.src, "inzhur.reit")}. ${uk ? "«Реально» — наша оцінка після девальвації гривні й ризиків, не обіцянка." : "“Realistic” is our estimate after hryvnia devaluation and risks, not a promise."}</p>` };
}

export const LIB = {
  ovdp(m) {
    const uk = L() === "uk";
    return [liveOvdp(m),
      { id: "what", title: uk ? "Що це" : "What it is", html: uk
        ? `<p>ОВДП — облігації внутрішньої державної позики: ви позичаєте гроші державі Україна під фіксовану ставку до дати погашення. Бувають гривневі й валютні (USD, EUR). Дохід фізичних осіб від ОВДП не оподатковується (ні ПДФО, ні військовий збір).</p>
           <p>Ставка фіксується в момент покупки й не змінюється до погашення. Продати раніше можна, але за ринковою ціною — вона може бути нижчою.</p>`
        : `<p>OVDP are Ukrainian government domestic bonds: you lend to the state at a fixed rate until maturity. They come in hryvnia and in USD/EUR. Income for individuals is tax-free in Ukraine.</p><p>The rate is fixed when you buy. Selling early is possible at the market price, which may be lower.</p>` },
      { id: "where", title: uk ? "Де купити і комісії" : "Where to buy and fees", html: `<table class="tbl"><thead><tr><th>${uk ? "Де" : "Where"}</th><th class="r">${uk ? "Комісія" : "Fee"}</th><th>${uk ? "Примітка" : "Note"}</th></tr></thead><tbody>
          <tr><td>Приват24</td><td class="r">0</td><td class="small muted">${uk ? "за даними банку для купівлі ОВДП" : "per the bank, for buying OVDP"}</td></tr>
          <tr><td>monobank</td><td class="r">0</td><td class="small muted">${uk ? "за неофіційними оглядами — перевірте в застосунку" : "per unofficial reviews — check in the app"}</td></tr>
          <tr><td>Дія</td><td class="r">0</td><td class="small muted">${uk ? "за оглядами" : "per reviews"}</td></tr>
          <tr><td>${uk ? "Брокери (ICU, Freedom Finance Україна та ін.)" : "Brokers (ICU, Freedom Finance Ukraine, etc.)"}</td><td class="r">${uk ? "буває" : "varies"}</td><td class="small muted">${uk ? "ширший вибір випусків, валютні ОВДП; дивіться тариф" : "wider choice, USD bonds; check the tariff"}</td></tr>
        </tbody></table><p class="hint">${uk ? "Одне старіше джерело згадує 15 грн за гривневі й 600 грн за валютні угоди — умови змінюються, перевіряйте перед покупкою." : "One older source mentions UAH 15 / UAH 600 per trade — terms change, check before buying."}</p>` },
      { id: "yield", title: uk ? "Дохідність: обіцяна і реальна" : "Yield: promised vs realistic", span: "full", html: `
        ${promise(uk ? [
          ["Гривневі ОВДП (жовт. 2026, Приват24)", "≈ 13,5–14,5% у грн", "≈ 4–6% у доларах"],
          ["Гривневі ОВДП (інші огляди)", "до 15–17,8% у грн", "≈ 5–8% у доларах"],
          ["Валютні ОВДП у USD", "зазвичай 3–4,5% у USD*", "≈ 3–4% у доларах"],
        ] : [
          ["UAH OVDP (Oct 2026, Privat24)", "≈ 13.5–14.5% in UAH", "≈ 4–6% in USD"],
          ["UAH OVDP (other reviews)", "up to 15–17.8% in UAH", "≈ 5–8% in USD"],
          ["USD OVDP", "usually 3–4.5% in USD*", "≈ 3–4% in USD"],
        ])}
        <p class="small">${uk ? "Гривнева ставка виглядає високою, але гривня з роками дешевшає. Реальна дохідність у доларах ≈ ставка мінус девальвація. За 2026 рік курс змінився приблизно з 41,5 до 45 грн/$ — це ~8%. Порахуйте зі своїми припущеннями:" : "The UAH rate looks high, but the hryvnia loses value over time. Real USD yield ≈ rate minus devaluation (about 8% in 2026: ~41.5 → 45 UAH/$). Try your own assumptions:"}</p>
        ${calcBox("ovdp", [{ k: "y", v: 14, label: uk ? "Ставка в грн, %" : "UAH rate, %" }, { k: "d", v: 8, label: uk ? "Девальвація гривні на рік, %" : "Hryvnia devaluation per year, %" }])}
        <p class="hint">* ${uk ? "Свіжих ставок аукціонів за валютними ОВДП на грудень 2026 знайти не вдалося; Мінфін у 2026 році скоротив валютні випуски. Дивіться поточну ставку в застосунку банку." : "No fresh USD auction yields for Dec 2026 were found; the Ministry cut USD issuance in 2026. Check the current rate in your bank app."}</p>` },
      { id: "risks", title: uk ? "Ризики" : "Risks", html: uk
        ? `<ul class="small"><li>Девальвація гривні — головний ризик гривневих ОВДП для того, хто рахує в доларах.</li><li>Ризик держави: під час війни можливі реструктуризації (хоча внутрішній борг досі обслуговується).</li><li>Гроші «заморожені» до погашення; продаж раніше — з дисконтом.</li></ul>`
        : `<ul class="small"><li>Hryvnia devaluation is the main risk for anyone counting in dollars.</li><li>Sovereign risk during the war (domestic debt has kept being paid so far).</li><li>Money is locked until maturity; early sale at a discount.</li></ul>` },
      { id: "src", title: uk ? "Джерела (станом на жовт.–лист. 2026)" : "Sources (Oct–Nov 2026)", html: sources([
        ["https://mind.ua/ovdp", "Mind.ua — ставки ОВДП"], ["https://privatbank.ua/ovdp", "ПриватБанк — ОВДП"], ["https://investor24.com.ua/brokers/privatbank/", "Investor24"],
        ["https://financer.com.ua/investytsii/viyskovi-obligatsii/", "Financer"], ["https://in-ukraine.biz.ua/ovdp-u-2026-rotsi-dokhidnist-de-kupyty-minimalna-suma-i-chy-krashche-za-depozyt/", "Укрбізнес"],
        ["https://www.monokarta.pp.ua/p/ovdp.html", "monobank (огляд)"], ["https://minfin.com.ua/ua/2026/03/03/169277694/", "Мінфін"], ["https://tradersunion.com/ua/interesting-articles/yaki-buvayut-obligaciyi/yak-investuvaty-v-ovdp/de-kupyty-ovdp/", "Tradersunion"]]) },
    ];
  },
  bonds() {
    const uk = L() === "uk";
    return [
      { id: "what", title: uk ? "Що це" : "What it is", span: "full", html: uk
        ? `<p>Корпоративна облігація — ви позичаєте гроші компанії. Вона платить купон (відсоток) і повертає номінал у дату погашення. Дохід вищий, ніж у держоблігацій США, бо вищий ризик, що компанія не заплатить.</p>
           <p>Альтернатива окремим облігаціям — фонд облігацій (наприклад AGGU / AGG у бібліотеці ETF): сотні емітентів, дефолт одного майже непомітний.</p>`
        : `<p>A corporate bond is a loan to a company: it pays a coupon and returns the face value at maturity. The yield is higher than US Treasuries because of default risk.</p><p>An alternative is a bond fund (e.g. AGGU / AGG in the ETF library): hundreds of issuers, so one default barely matters.</p>` },
      { id: "freedom", title: uk ? "Облігації Freedom Finance (FFSPC)" : "Freedom Finance bonds (FFSPC)", span: "full", html: `<table class="tbl"><thead><tr><th>${uk ? "Випуск" : "Issue"}</th><th class="r">${uk ? "Купон, USD" : "Coupon, USD"}</th><th class="r">${uk ? "Погашення" : "Maturity"}</th></tr></thead><tbody>
          <tr><td>Freedom Finance SPC 10% 2027 (FFSPC3.0527)</td><td class="r">10%</td><td class="r">26.05.2027</td></tr>
          <tr><td>FFSPC1.0329</td><td class="r">9%</td><td class="r">03.2029</td></tr>
          <tr><td>FFSPC2.0929</td><td class="r">8,5%</td><td class="r">09.2029</td></tr>
          <tr><td>FFSPC1.1228</td><td class="r">10,4%</td><td class="r">19.12.2028</td></tr></tbody></table>
        <p class="small">${uk ? "Гарант — Freedom Holding Corp. Купівля через Freedom24 за тарифом власника сайту: 0,5% від суми + $5 за заявку (облігації). Зверніть увагу: емітент — та сама група, що й ваш брокер, тож ризик подвійний." : "Guaranteed by Freedom Holding Corp. Buying via Freedom24 on the owner's tariff: 0.5% + $5 per order for bonds. Note: the issuer is the same group as your broker — a double exposure."}</p>` },
      { id: "yield", title: uk ? "Дохідність: обіцяна і реальна" : "Yield: promised vs realistic", span: "full", html: `
        ${promise(uk ? [["Купон FFSPC", "8,5–10,4% у USD", "≈ 7–8,5% у USD"], ["Фонд облігацій (AGGU / AGG)", "≈ 4–5% у USD", "≈ 4% у USD"]] : [["FFSPC coupon", "8.5–10.4% in USD", "≈ 7–8.5% in USD"], ["Bond fund (AGGU / AGG)", "≈ 4–5% in USD", "≈ 4% in USD"]])}
        <p class="small">${uk ? "Купон — це максимум, якщо все піде добре. Реалістично відняти: очікувані втрати від дефолтів (для емітентів рівня «B» історично ~1,5–2,5% на рік) і комісію «туди й назад», розкладену на строк володіння:" : "The coupon is the best case. Subtract expected default losses (historically ~1.5–2.5% a year for B-rated issuers) and round-trip fees spread over the holding period:"}</p>
        ${calcBox("bond", [{ k: "c", v: 10, label: uk ? "Купон, %" : "Coupon, %" }, { k: "loss", v: 2, label: uk ? "Втрати від дефолтів, %/рік" : "Default losses, %/yr" }, { k: "fee", v: 1.5, label: uk ? "Комісії туди й назад, %" : "Round-trip fees, %" }, { k: "years", v: 1.5, label: uk ? "Тримаю років" : "Years held" }])}` },
      { id: "src", title: uk ? "Джерела" : "Sources", html: sources([["https://cbonds.com/bonds/1861405/", "Cbonds — FFSPC 10% 2027"], ["https://finspot.kz/market/bonds/aix/FFSPC1.1228", "Finspot — FFSPC1.1228"], ["https://fbroker.kz/news/48991-obligacii-s-doxodnostiu-do-9-godovyx-v-usd-freedom-finance-spc-ffspc10329-ru-2", "Freedom Broker — FFSPC1.0329"]]) },
    ];
  },
  inzhur(m) {
    const uk = L() === "uk";
    return [liveFunds(m),
      { id: "what", title: uk ? "Що це" : "What it is", span: "full", html: uk
        ? `<p>Inzhur REIT — український фонд нерухомості: купуєте сертифікати (≈ 11,5 грн за штуку), фонд володіє комерційною нерухомістю (ТРЦ, склади, магазини) і щомісяця ділиться орендним доходом.</p>
           <p>Як інвестувати: застосунок Inzhur, мінімальна сума невелика. Купівля — за вартістю чистих активів (ВЧА) + 1%, продаж — за ВЧА (з 2026 року). Дивіденди — щомісяця в гривнях за курсом НБУ, податки фонд утримує сам.</p>`
        : `<p>Inzhur REIT is a Ukrainian real-estate fund: you buy certificates (≈ UAH 11.5 each), the fund owns commercial property and shares rental income monthly.</p><p>How: the Inzhur app, small minimum. Buy at NAV + 1%, sell at NAV (since 2026). Monthly dividends in UAH at the NBU rate, taxes withheld by the fund.</p>` },
      { id: "yield", title: uk ? "Дохідність: обіцяна і реальна" : "Return: promised vs realistic", span: "full", html: `
        ${promise(uk ? [
          ["Прогноз фонду", "від 9,5% на рік у USD", "—"],
          ["Звіт фонду за 12 міс. (вер.–лист. 2026)", "≈ 15,9% у USD", "—"],
          ["Незалежні огляди (трав.–2026 і пізніше)", "≈ 11,7–13% у USD", "—"],
          ["Наш орієнтир для планування", "—", "≈ 6–8% у USD"],
        ] : [
          ["Fund forecast", "from 9.5% a year in USD", "—"],
          ["Fund report, last 12m (Sep–Nov 2026)", "≈ 15.9% in USD", "—"],
          ["Independent reviews (May 2026 on)", "≈ 11.7–13% in USD", "—"],
          ["Our planning estimate", "—", "≈ 6–8% in USD"],
        ])}
        <p class="small">${uk ? "Чому нижче за звіти: 12-місячні цифри включають ріст вартості сертифікатів у добрий рік; виплати в гривнях, тож девальвація з'їдає частину; є спред 1% на вході; ризик війни для нерухомості й низька ліквідність. Порахуйте самі (дивіденди у вересні 2026: 0,093 грн на сертифікат 11,49 грн ≈ 0,8% на місяць ≈ 9,7% на рік у грн):" : "Why lower than reports: 12-month figures include certificate price growth in a good year; payouts are in UAH so devaluation eats part; 1% entry spread; war risk to property and low liquidity. Try it (Sept 2026 dividend: UAH 0.093 on a UAH 11.49 certificate ≈ 0.8%/month ≈ 9.7%/yr in UAH):"}</p>
        ${calcBox("inzhur", [{ k: "div", v: 9.7, label: uk ? "Дивіденди, % на рік (грн)" : "Dividends, %/yr (UAH)" }, { k: "g", v: 6, label: uk ? "Ріст вартості, %/рік (грн)" : "Value growth, %/yr (UAH)" }, { k: "d", v: 8, label: uk ? "Девальвація, %/рік" : "Devaluation, %/yr" }, { k: "cost", v: 0.5, label: uk ? "Спред і витрати, %/рік" : "Spread & costs, %/yr" }])}` },
      { id: "risks", title: uk ? "Ризики" : "Risks", html: uk
        ? `<ul class="small"><li>Пошкодження нерухомості під час війни, падіння орендних ставок.</li><li>Виплати в гривнях — ризик девальвації.</li><li>Ліквідність: продати багато швидко може бути складно.</li><li>Аудит Deloitte за 2025: чиста думка по фонду, але із застереженням щодо керуючої компанії.</li><li>Дохідність не гарантована — це прямо зазначають і самі огляди.</li></ul>`
        : `<ul class="small"><li>War damage to property, falling rents.</li><li>UAH payouts — devaluation risk.</li><li>Liquidity: selling a lot quickly can be hard.</li><li>Deloitte 2025 audit: clean opinion on the fund, qualified on the management company.</li><li>Returns are not guaranteed.</li></ul>` },
      { id: "src", title: uk ? "Джерела" : "Sources", html: sources([["https://www.inzhur.reit/news/veresen-2026-zvit-pro-torgi-ta-aktivnist-investoriv-inzhur-u-richnij-dinamiczi", "Inzhur — звіт за вересень 2026"],
        ["https://invest-radar.com/news/ohlyad-inzhur-2026-dokhidnist-ryzyky-vidhuky-investoriv-ta-investytsiyni-propozytsii", "Invest Radar — огляд 2026"], ["https://kapitalistka.com/projects/inzhur-reit", "Kapitalistka"],
        ["https://kapitalistka.com/news/inzhur-reit-pershyi-audyt-deloitte-2025", "Аудит Deloitte"], ["https://finomo.com.ua/investments/funds/inzhur-reit", "Finomo"], ["https://investok.com.ua/inzhur/", "Investok"]]) },
    ];
  },
};
