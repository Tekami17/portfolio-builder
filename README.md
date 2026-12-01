# Portfolio Builder

An educational, installable web app (PWA) that helps a person build their own diversified ETF portfolio from a short questionnaire. **Not investment advice.**

- Static site on GitHub Pages: plain HTML/CSS/ES modules, no build step.
- Accounts with email + password and optional TOTP two-factor auth (Google / Microsoft Authenticator) via Supabase Auth.
- One `profiles` row per user in Supabase Postgres, protected by Row Level Security (`supabase/schema.sql`); with 2FA turned on, the row is only reachable after the code (aal2).
- Free daily price snapshot: a GitHub Actions workflow fetches Yahoo Finance closes into `data/market.json`.
- UA / EN interface.

## What it does

1. Questionnaire: goal (amount + year, or none), starting capital, monthly contribution, horizon, expected return, six behavioural risk questions, crypto yes/no, accumulating vs distributing funds, broker fees, currency.
2. Risk level 1–5 (capped by short horizon / no emergency fund) → model portfolio of ACC / DIST ETF pairs: S&P 500, world ex-US, emerging markets, consumer staples, health care, T-bills, global bonds, commodities, gold, optional bitcoin ≤ 10%.
3. Reality check: compares the expected return and the goal with what the risk level can plausibly deliver and offers one-click fixes.
4. Editing with sliders, fund swaps and toggles; live return, volatility, diversification ratio and concentration warnings.
5. Monte Carlo forecast (2,000 paths), historical / hypothetical stress test on long-history proxies, exposure by asset type, region, currency and sector.
6. "What to buy this month": whole shares, broker fees, minimum order size, rotation of funds for small amounts.

## Files

| Path | What |
|---|---|
| `index.html`, `css/app.css` | Shell and the dark "M1 Mono + blue" theme |
| `js/app.js` | UI, routing (`#/tab`), auth screens |
| `js/engine.js` | Risk profile, model, stats, Monte Carlo, stress test, buy plan |
| `js/data.js` | Funds, ACC/DIST pairs, assumptions, models, broker presets |
| `js/i18n.js` | Ukrainian and English texts |
| `js/store.js`, `js/config.js` | Supabase client (public URL + anon key only) and storage |
| `scripts/fetch_prices.py` | Daily snapshot (stdlib only) |
| `supabase/schema.sql` | Table + RLS policies |
| `docs/SETUP_UA.md`, `docs/SHARE_UA.md` | Owner setup and sharing guides (Ukrainian) |

## Run locally

```bash
python3 -m http.server 8790
```

Open <http://localhost:8790>. Without `js/config.js` values the app runs in demo mode (data in the browser only).

## Security notes

- Only the Supabase **public anon / publishable** key belongs in `js/config.js`. Never commit a `service_role` / secret key.
- All access control lives in the database policies, not in the frontend.
