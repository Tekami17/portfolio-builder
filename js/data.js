// Fund universe, asset classes and long-run assumptions.
// Everything here is educational and approximate. Numbers are nominal, in USD, per year.

// Market proxies with long histories, used for the stress test and for volatility / correlation.
export const PROXIES = ["SPY", "EFA", "EEM", "BIL", "AGG", "XLP", "XLV", "DBC", "GLD", "BTC-USD"];

// Long-run assumptions per proxy (expected return, volatility). Deliberately conservative and round.
export const ASSUME = {
  "SPY":     { ret: 0.070, vol: 0.16 },
  "EFA":     { ret: 0.070, vol: 0.17 },
  "EEM":     { ret: 0.075, vol: 0.21 },
  "BIL":     { ret: 0.035, vol: 0.005 },
  "AGG":     { ret: 0.043, vol: 0.06 },
  "XLP":     { ret: 0.060, vol: 0.13 },
  "XLV":     { ret: 0.065, vol: 0.15 },
  "DBC":     { ret: 0.040, vol: 0.18 },
  "GLD":     { ret: 0.040, vol: 0.15 },
  "BTC-USD": { ret: 0.100, vol: 0.65 },
};

// Fallback correlations (used until the daily snapshot provides measured ones).
const C = {
  "SPY|EFA": .85, "SPY|EEM": .72, "SPY|BIL": 0, "SPY|AGG": .15, "SPY|XLP": .65, "SPY|XLV": .75, "SPY|DBC": .35, "SPY|GLD": .10, "SPY|BTC-USD": .35,
  "EFA|EEM": .80, "EFA|BIL": 0, "EFA|AGG": .2, "EFA|XLP": .6, "EFA|XLV": .65, "EFA|DBC": .45, "EFA|GLD": .2, "EFA|BTC-USD": .3,
  "EEM|BIL": 0, "EEM|AGG": .2, "EEM|XLP": .5, "EEM|XLV": .55, "EEM|DBC": .5, "EEM|GLD": .3, "EEM|BTC-USD": .3,
  "BIL|AGG": .1, "BIL|XLP": 0, "BIL|XLV": 0, "BIL|DBC": 0, "BIL|GLD": 0, "BIL|BTC-USD": 0,
  "AGG|XLP": .25, "AGG|XLV": .2, "AGG|DBC": 0, "AGG|GLD": .35, "AGG|BTC-USD": .1,
  "XLP|XLV": .65, "XLP|DBC": .2, "XLP|GLD": .1, "XLP|BTC-USD": .15,
  "XLV|DBC": .2, "XLV|GLD": .1, "XLV|BTC-USD": .2,
  "DBC|GLD": .4, "DBC|BTC-USD": .2,
  "GLD|BTC-USD": .15,
};
export function defaultCorr(a, b) {
  if (a === b) return 1;
  return C[a + "|" + b] ?? C[b + "|" + a] ?? 0.3;
}

// Sector mix (share of fund) used for the diversification view. Approximate.
const SP500_SECTORS = { tech: .31, fin: .13, health: .10, disc: .10, comm: .09, ind: .08, staples: .06, energy: .03, util: .025, re: .02, mat: .02 };
const EXUS_SECTORS = { fin: .22, ind: .15, tech: .13, disc: .10, health: .09, staples: .07, mat: .07, comm: .06, energy: .05, util: .03, re: .03 };
const EM_SECTORS = { tech: .24, fin: .23, disc: .13, comm: .09, mat: .07, ind: .07, energy: .05, staples: .05, health: .04, util: .03, re: .02 };

// Regions and currency exposure (share of fund).
const R_US = { us: 1 }, CUR_USD = { USD: 1 };
const R_EXUS = { europe: .42, japan: .15, pacific: .10, canada: .08, em: .25 };
const CUR_EXUS = { EUR: .26, JPY: .15, GBP: .10, CHF: .06, CAD: .08, AUD: .05, EMFX: .25, Other: .05 };
const R_EXUS_DEV = { europe: .58, japan: .21, pacific: .10, canada: .11 };
const CUR_EXUS_DEV = { EUR: .36, JPY: .21, GBP: .14, CHF: .08, CAD: .11, AUD: .07, Other: .03 };
const R_EM = { em: 1 }, CUR_EM = { EMFX: 1 };

// Asset classes ("sleeves"). Each lists fund options as ACC / DIST pairs.
// acc: accumulating share class (reinvests income), dist: distributing / US-listed version that pays out.
export const SLEEVES = [
  {
    key: "us", proxy: "SPY", kind: "equity", color: "#2f5fd0",
    sectors: SP500_SECTORS, regions: R_US, currencies: CUR_USD,
    options: [
      { acc: "VUAA", dist: "SPYM" },
      { acc: "CSPX", dist: "VOO" },
      { acc: "SPYL", dist: "IVV" },
    ],
  },
  {
    key: "exus", proxy: "EFA", kind: "equity", color: "#1f8a7a",
    sectors: EXUS_SECTORS, regions: R_EXUS, currencies: CUR_EXUS,
    options: [
      { acc: null, dist: "VXUS", noAccNote: true },
      { acc: "EXUS", dist: "VEA", devOnly: true },
    ],
  },
  {
    key: "em", proxy: "EEM", beta: 1, kind: "equity", color: "#b7791f",
    sectors: EM_SECTORS, regions: R_EM, currencies: CUR_EM,
    options: [{ acc: "EIMI", dist: "VWO" }],
  },
  {
    key: "staples", proxy: "XLP", kind: "equity", color: "#6d4fc2",
    sectors: { staples: 1 }, regions: R_US, currencies: CUR_USD,
    options: [{ acc: "SXLP", dist: "XLP" }],
  },
  {
    key: "health", proxy: "XLV", kind: "equity", color: "#b4445f",
    sectors: { health: 1 }, regions: R_US, currencies: CUR_USD,
    options: [{ acc: "SXLV", dist: "XLV" }],
  },
  {
    key: "tbills", proxy: "BIL", kind: "cash", color: "#5f7f22",
    regions: { us: 1 }, currencies: CUR_USD,
    options: [
      { acc: "IB01", dist: "SGOV" },
      { acc: "XEON", dist: null, eur: true },
    ],
  },
  {
    key: "bonds", proxy: "AGG", kind: "bond", color: "#2a7fb8",
    regions: { global: 1 }, currencies: CUR_USD,
    options: [{ acc: "AGGU", dist: "AGG" }],
  },
  {
    key: "commod", proxy: "DBC", kind: "real", color: "#8a5a3c",
    regions: { global: 1 }, currencies: { Commodities: 1 },
    options: [{ acc: "CMOD", dist: "PDBC" }],
  },
  {
    key: "gold", proxy: "GLD", kind: "real", color: "#9a8a2c",
    regions: { global: 1 }, currencies: { Gold: 1 },
    options: [{ acc: "IGLN", dist: "GLDM", noPayout: true }],
  },
  {
    key: "crypto", proxy: "BTC-USD", kind: "crypto", color: "#4b5563",
    regions: { global: 1 }, currencies: { Crypto: 1 },
    options: [{ acc: null, dist: "IBIT", noPayout: true }, { acc: null, dist: "FBTC", noPayout: true }],
  },
  {
    // Ukrainian real-estate fund bought in the Inzhur app; price comes daily from inzhur.reit. Off by default.
    key: "reit_ua", proxy: "UA", ret: 0.07, vol: 0.15, kind: "real", color: "#8f6a4a",
    regions: { ukraine: 1 }, currencies: { UAH: 1 },
    options: [{ acc: null, dist: "INZHUR-REIT" }],
  },
  {
    // Ukrainian government bonds; "OVDP" = the best-yield bond on sale in Inzhur (picked daily). Off by default.
    key: "ovdp", proxy: "UA", ret: 0.05, vol: 0.10, kind: "bond", color: "#c0a23a",
    regions: { ukraine: 1 }, currencies: { UAH: 1 },
    options: [{ acc: null, dist: "OVDP" }],
  },
  {
    // Other Inzhur funds (energy plant, defence-industry loans). Off by default.
    key: "fund_ua", proxy: "UA", ret: 0.08, vol: 0.20, kind: "real", color: "#5f7d3a",
    regions: { ukraine: 1 }, currencies: { UAH: 1 },
    options: [{ acc: null, dist: "INZHUR-ENERGY" }, { acc: null, dist: "INZHUR-MILTECH" }],
  },
];
// Classes used only for a person's real holdings (not part of the model portfolios).
SLEEVES.push(
  {
    key: "world", proxy: "SPY", blend: { "SPY": .63, "EFA": .27, "EEM": .10 }, ret: 0.07, vol: 0.15, kind: "equity", color: "#3a6ea5", holdingOnly: true,
    sectors: { tech: .25, fin: .16, health: .10, disc: .10, ind: .10, comm: .08, staples: .06, energy: .04, mat: .04, util: .03, re: .02 },
    regions: { us: .63, europe: .15, japan: .05, pacific: .03, canada: .03, em: .11 },
    currencies: { USD: .63, EUR: .10, JPY: .05, GBP: .04, Other: .07, EMFX: .11 },
    options: [{ acc: "VWCE", dist: "VT" }],
  },
  {
    key: "stock_us", proxy: "SPY", beta: 1.2, ret: 0.07, vol: 0.30, kind: "equity", color: "#7a4fd0", holdingOnly: true,
    sectors: { tech: .5, disc: .2, comm: .15, fin: .15 }, regions: R_US, currencies: CUR_USD, options: [],
  },
  { key: "cash", proxy: "BIL", ret: 0.0, vol: 0.0, kind: "cash", color: "#6b7280", holdingOnly: true, regions: { us: 1 }, currencies: CUR_USD, options: [] },
  {
    key: "energy", proxy: "SPY", beta: 0.9, ret: 0.06, vol: 0.25, kind: "equity", color: "#a15c2e",   // optional in the target, off by default
    sectors: { energy: 1 }, regions: R_US, currencies: CUR_USD, options: [{ acc: "SXLE", dist: "XLE" }, { acc: "IUES", dist: "VDE" }],
  },
  {
    key: "tech", proxy: "SPY", beta: 1.2, ret: 0.07, vol: 0.24, kind: "equity", color: "#3d58b8", holdingOnly: true,
    sectors: { tech: 1 }, regions: R_US, currencies: CUR_USD, options: [{ acc: "SXLK", dist: "XLK" }, { acc: "IUIT", dist: "XLK" }],
  },
  { key: "bond_corp", proxy: "AGG", beta: 1.3, ret: 0.07, vol: 0.08, kind: "bond", color: "#2b6f8f", holdingOnly: true, regions: { global: 1 }, currencies: CUR_USD, options: [] },
  {
    key: "other", proxy: "SPY", ret: 0.06, vol: 0.25, kind: "equity", color: "#8b6f5c", holdingOnly: true,
    sectors: SP500_SECTORS, regions: { global: 1 }, currencies: { Other: 1 }, options: [],
  },
);
export const SLEEVE = Object.fromEntries(SLEEVES.map(s => [s.key, s]));
export const MODEL_SLEEVES = SLEEVES.filter(s => !s.holdingOnly);

// Fund facts. y = Yahoo symbol, ter = yearly fee %, ex = where it trades.
export const FUNDS = {
  VUAA: { y: "VUAA.L", ter: 0.07, ex: "LSE", type: "acc", dom: "IE", name: "Vanguard S&P 500 UCITS ETF (Acc)" },
  CSPX: { y: "CSPX.L", ter: 0.07, ex: "LSE", type: "acc", dom: "IE", name: "iShares Core S&P 500 UCITS ETF (Acc)" },
  SPYL: { y: "SPYL.L", ter: 0.03, ex: "LSE", type: "acc", dom: "IE", name: "SPDR S&P 500 UCITS ETF (Acc)" },
  SPYM: { y: "SPYM", ter: 0.02, ex: "NYSE", type: "dist", dom: "US", name: "SPDR Portfolio S&P 500 ETF" },
  VOO:  { y: "VOO", ter: 0.03, ex: "NYSE", type: "dist", dom: "US", name: "Vanguard S&P 500 ETF" },
  IVV:  { y: "IVV", ter: 0.03, ex: "NYSE", type: "dist", dom: "US", name: "iShares Core S&P 500 ETF" },
  VXUS: { y: "VXUS", ter: 0.05, ex: "NASDAQ", type: "dist", dom: "US", name: "Vanguard Total International Stock ETF" },
  EXUS: { y: "EXUS.L", ter: 0.15, ex: "LSE", type: "acc", dom: "IE", name: "Xtrackers MSCI World ex USA UCITS ETF 1C" },
  VEA:  { y: "VEA", ter: 0.03, ex: "NYSE", type: "dist", dom: "US", name: "Vanguard FTSE Developed Markets ETF" },
  EIMI: { y: "EIMI.L", ter: 0.18, ex: "LSE", type: "acc", dom: "IE", name: "iShares Core MSCI EM IMI UCITS ETF (Acc)" },
  VWO:  { y: "VWO", ter: 0.07, ex: "NYSE", type: "dist", dom: "US", name: "Vanguard FTSE Emerging Markets ETF" },
  SXLP: { y: "SXLP.L", ter: 0.15, ex: "LSE", type: "acc", dom: "IE", name: "SPDR S&P US Consumer Staples Select Sector UCITS ETF" },
  XLP:  { y: "XLP", ter: 0.08, ex: "NYSE", type: "dist", dom: "US", name: "Consumer Staples Select Sector SPDR" },
  SXLV: { y: "SXLV.L", ter: 0.15, ex: "LSE", type: "acc", dom: "IE", name: "SPDR S&P US Health Care Select Sector UCITS ETF" },
  XLV:  { y: "XLV", ter: 0.08, ex: "NYSE", type: "dist", dom: "US", name: "Health Care Select Sector SPDR" },
  IB01: { y: "IB01.L", ter: 0.07, ex: "LSE", type: "acc", dom: "IE", name: "iShares $ Treasury Bond 0-1yr UCITS ETF (Acc)" },
  SGOV: { y: "SGOV", ter: 0.09, ex: "NYSE", type: "dist", dom: "US", name: "iShares 0-3 Month Treasury Bond ETF" },
  XEON: { y: "XEON.DE", ter: 0.10, ex: "XETRA", type: "acc", dom: "LU", name: "Xtrackers II EUR Overnight Rate Swap UCITS ETF 1C" },
  AGGU: { y: "AGGU.L", ter: 0.10, ex: "LSE", type: "acc", dom: "IE", name: "iShares Core Global Aggregate Bond UCITS ETF USD Hedged (Acc)" },
  AGG:  { y: "AGG", ter: 0.03, ex: "NYSE", type: "dist", dom: "US", name: "iShares Core U.S. Aggregate Bond ETF" },
  CMOD: { y: "CMOD.L", ter: 0.19, ex: "LSE", type: "acc", dom: "IE", name: "Invesco Bloomberg Commodity UCITS ETF" },
  PDBC: { y: "PDBC", ter: 0.59, ex: "NASDAQ", type: "dist", dom: "US", name: "Invesco Optimum Yield Diversified Commodity ETF" },
  IGLN: { y: "IGLN.L", ter: 0.12, ex: "LSE", type: "etc", dom: "IE", name: "iShares Physical Gold ETC" },
  GLDM: { y: "GLDM", ter: 0.10, ex: "NYSE", type: "none", dom: "US", name: "SPDR Gold MiniShares" },
  IBIT: { y: "IBIT", ter: 0.25, ex: "NASDAQ", type: "none", dom: "US", name: "iShares Bitcoin Trust ETF" },
  "INZHUR-ENERGY": { src: "inzhur", ter: 0, ex: "Inzhur", type: "acc", dom: "UA", name: "Inzhur Energy (інвестиційні сертифікати)" },
  "INZHUR-MILTECH": { src: "inzhur", ter: 0, ex: "Inzhur", type: "dist", dom: "UA", name: "Inzhur MilTech (інвестиційні сертифікати)" },
  OVDP: { src: "inzhur", ter: 0, ex: "Inzhur", type: "dist", dom: "UA", name: "ОВДП з найвищою дохідністю в Inzhur (до ~2,5 року)" },
  "INZHUR-REIT": { src: "inzhur", ter: 0, ex: "Inzhur", type: "dist", dom: "UA", name: "Inzhur REIT (інвестиційні сертифікати)" },
  FBTC: { y: "FBTC", ter: 0.25, ex: "NYSE", type: "none", dom: "US", name: "Fidelity Wise Origin Bitcoin Fund" },
};

// Other common tickers a person may already own: price is fetched daily, cls = asset class.
export const EXTRA = {
  SPY:   { y: "SPY", cls: "us", name: "SPDR S&P 500 ETF" },
  VTI:   { y: "VTI", cls: "us", name: "Vanguard Total Stock Market ETF" },
  QQQ:   { y: "QQQ", cls: "us", name: "Invesco QQQ (Nasdaq-100)" },
  SCHD:  { y: "SCHD", cls: "us", name: "Schwab US Dividend Equity ETF" },
  VUSA:  { y: "VUSD.L", cls: "us", name: "Vanguard S&P 500 UCITS ETF (Dist)" },
  SXR8:  { y: "SXR8.DE", cls: "us", name: "iShares Core S&P 500 UCITS ETF (Acc, EUR)" },
  VT:    { y: "VT", cls: "world", name: "Vanguard Total World Stock ETF" },
  VWCE:  { y: "VWCE.DE", cls: "world", name: "Vanguard FTSE All-World UCITS ETF (Acc)" },
  IWDA:  { y: "IWDA.L", cls: "world", name: "iShares Core MSCI World UCITS ETF (Acc)" },
  ACWI:  { y: "ACWI", cls: "world", name: "iShares MSCI ACWI ETF" },
  IEFA:  { y: "IEFA", cls: "exus", name: "iShares Core MSCI EAFE ETF" },
  EFA:   { y: "EFA", cls: "exus", name: "iShares MSCI EAFE ETF" },
  IEMG:  { y: "IEMG", cls: "em", name: "iShares Core MSCI Emerging Markets ETF" },
  BND:   { y: "BND", cls: "bonds", name: "Vanguard Total Bond Market ETF" },
  TLT:   { y: "TLT", cls: "bonds", name: "iShares 20+ Year Treasury Bond ETF" },
  IEF:   { y: "IEF", cls: "bonds", name: "iShares 7-10 Year Treasury Bond ETF" },
  SHY:   { y: "SHY", cls: "tbills", name: "iShares 1-3 Year Treasury Bond ETF" },
  BIL:   { y: "BIL", cls: "tbills", name: "SPDR Bloomberg 1-3 Month T-Bill ETF" },
  GLD:   { y: "GLD", cls: "gold", name: "SPDR Gold Shares" },
  IAU:   { y: "IAU", cls: "gold", name: "iShares Gold Trust" },
  SLV:   { y: "SLV", cls: "commod", name: "iShares Silver Trust" },
  DBC:   { y: "DBC", cls: "commod", name: "Invesco DB Commodity Index Fund" },
  BTC:   { y: "BTC-USD", cls: "crypto", name: "Bitcoin", coin: true },
  ETH:   { y: "ETH-USD", cls: "crypto", name: "Ethereum", coin: true },
  ETHA:  { y: "ETHA", cls: "crypto", name: "iShares Ethereum Trust ETF" },
  TON:   { y: "TON11419-USD", cls: "crypto", name: "Toncoin", coin: true },
  SOL:   { y: "SOL-USD", cls: "crypto", name: "Solana", coin: true },
  SXLE:  { y: "SXLE.L", cls: "energy", name: "SPDR S&P US Energy Select Sector UCITS ETF (Acc)", ter: 0.15, type: "acc", ex: "LSE", dom: "IE" },
  IUES:  { y: "IUES.L", cls: "energy", name: "iShares S&P 500 Energy Sector UCITS ETF (Acc)", ter: 0.15, type: "acc", ex: "LSE", dom: "IE" },
  XLE:   { y: "XLE", cls: "energy", name: "Energy Select Sector SPDR ETF", ter: 0.08, type: "dist", ex: "NYSE", dom: "US" },
  VDE:   { y: "VDE", cls: "energy", name: "Vanguard Energy ETF", ter: 0.09, type: "dist", ex: "NYSE", dom: "US" },
  IXC:   { y: "IXC", cls: "energy", name: "iShares Global Energy ETF", ter: 0.40, type: "dist" },
  SXLK:  { y: "SXLK.L", cls: "tech", name: "SPDR S&P US Technology Select Sector UCITS ETF (Acc)", ter: 0.15, type: "acc" },
  IUIT:  { y: "IUIT.L", cls: "tech", name: "iShares S&P 500 Information Technology Sector UCITS ETF (Acc)", ter: 0.15, type: "acc" },
  XLK:   { y: "XLK", cls: "tech", name: "Technology Select Sector SPDR ETF", ter: 0.08, type: "dist" },
  AAPL:  { y: "AAPL", cls: "stock_us", name: "Apple" },
  MSFT:  { y: "MSFT", cls: "stock_us", name: "Microsoft" },
  NVDA:  { y: "NVDA", cls: "stock_us", name: "NVIDIA" },
  AMZN:  { y: "AMZN", cls: "stock_us", name: "Amazon" },
  GOOGL: { y: "GOOGL", cls: "stock_us", name: "Alphabet (Google)" },
  META:  { y: "META", cls: "stock_us", name: "Meta Platforms" },
  TSLA:  { y: "TSLA", cls: "stock_us", name: "Tesla" },
  JPM:   { y: "JPM", cls: "stock_us", name: "JPMorgan Chase" },
  V:     { y: "V", cls: "stock_us", name: "Visa" },
  KO:    { y: "KO", cls: "stock_us", name: "Coca-Cola" },
  JNJ:   { y: "JNJ", cls: "stock_us", name: "Johnson & Johnson" },
};

// Base models by risk level 1..5 (percent). Crypto is added separately if the person wants it.
export const MODELS = {
  1: { tbills: 35, bonds: 25, us: 18, exus: 7, staples: 5, health: 5, gold: 5 },
  2: { tbills: 20, bonds: 20, us: 28, exus: 10, staples: 6, health: 6, commod: 4, gold: 6 },
  3: { tbills: 10, bonds: 10, us: 40, exus: 15, em: 3, staples: 6, health: 6, commod: 5, gold: 5 },
  4: { tbills: 5, us: 50, exus: 17, em: 5, staples: 6, health: 6, commod: 6, gold: 5 },
  5: { us: 58, exus: 18, em: 7, staples: 4, health: 5, commod: 5, gold: 3 },
};
export const CRYPTO_BY_LEVEL = { 1: 1, 2: 2, 3: 4, 4: 6, 5: 8 };
export const CRYPTO_CAP = 10;

// Broker fee presets. Approximate public tariffs; always check your broker's current price list.
export const BROKERS = {
  freedom24: { pct: 0.5, perShare: 0.012, perOrder: 1.2, min: 0 },
  ibkr:      { pct: 0.05, perShare: 0, perOrder: 0, min: 1.7 },
  t212:      { pct: 0.15, perShare: 0, perOrder: 0, min: 0 },
  custom:    { pct: 0, perShare: 0, perOrder: 0, min: 0 },
};

export const CURRENCIES = ["USD", "EUR", "UAH", "GBP", "PLN"];

// Hypothetical shocks (per proxy). Historical ones come from the daily snapshot.
export const HYPO = [
  { key: "h_crash", shocks: { "SPY": -.30, "EFA": -.30, "EEM": -.35, "XLP": -.15, "XLV": -.15, "DBC": -.15, "AGG": .02, "GLD": .05, "BTC-USD": -.45, "BIL": 0 } },
  { key: "h_infl", shocks: { "SPY": -.18, "EFA": -.18, "EEM": -.20, "XLP": -.05, "XLV": -.05, "DBC": .20, "AGG": -.13, "GLD": 0, "BTC-USD": -.60, "BIL": .01 } },
  { key: "h_recess", shocks: { "SPY": -.25, "EFA": -.25, "EEM": -.30, "XLP": -.08, "XLV": -.08, "DBC": -.25, "AGG": .05, "GLD": .10, "BTC-USD": -.50, "BIL": 0 } },
  { key: "h_crypto", shocks: { "BTC-USD": -.60 } },
  { key: "h_ukraine", shocks: { "UA": -.30 } },
];

// Built-in fallback for historical scenarios (peak-to-trough proxy moves), replaced by data/market.json.
export const HIST_FALLBACK = [
  { key: "gfc", period: "2007-10-09 → 2009-03-09", shocks: { "SPY": -.55, "EFA": -.59, "EEM": -.61, "BIL": .02, "AGG": .06, "XLP": -.30, "XLV": -.38, "DBC": -.43, "GLD": .25 } },
  { key: "covid", period: "2020-02-19 → 2020-03-23", shocks: { "SPY": -.34, "EFA": -.33, "EEM": -.32, "BIL": .002, "AGG": -.03, "XLP": -.24, "XLV": -.28, "DBC": -.25, "GLD": -.03, "BTC-USD": -.37 } },
  { key: "bear2022", period: "2022-01-03 → 2022-10-12", shocks: { "SPY": -.25, "EFA": -.28, "EEM": -.31, "BIL": .007, "AGG": -.16, "XLP": -.07, "XLV": -.12, "DBC": .20, "GLD": -.09, "BTC-USD": -.59 } },
  { key: "cryptowinter", period: "2021-11-08 → 2022-11-21", shocks: { "SPY": -.17, "EFA": -.19, "EEM": -.28, "BIL": .01, "AGG": -.14, "XLP": .02, "XLV": -.02, "DBC": .23, "GLD": -.04, "BTC-USD": -.76 } },
];
