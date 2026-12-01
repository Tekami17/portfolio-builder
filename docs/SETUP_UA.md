# Як запустити сайт (одноразове налаштування)

Сайт складається з двох безкоштовних частин:

- **GitHub Pages** показує сам сайт (HTML/JS) за адресою `https://<ваш-логін>.github.io/portfolio-builder/`.
- **Supabase** зберігає акаунти (email + пароль + 2FA) і профілі. Кожна людина бачить лише свій рядок: це забезпечує Row Level Security у базі.

Паролі й коди ви вводите самі. Claude не вводить облікові дані замість вас.

---

## 1. Supabase (≈10 хвилин)

1. Відкрийте <https://supabase.com> → **Start your project** → увійдіть (зручно через GitHub).
2. **New project**:
   - Name: `portfolio-builder`
   - Database password: згенеруйте й збережіть у менеджері паролів (сайту він не потрібен).
   - Region: **Central EU (Frankfurt)**.
   - Тариф: **Free**.
3. Коли проєкт створиться: **SQL Editor → New query**, вставте весь вміст файлу `supabase/schema.sql` і натисніть **Run**. Має з'явитися «Success. No rows returned».
4. **Authentication → Sign In / Providers → Email**:
   - Email увімкнено.
   - **Confirm email: вимкніть.** Вбудована пошта Supabase на безкоштовному тарифі надсилає листи лише учасникам вашої команди в Supabase, тож друзі не отримали б листа з підтвердженням. (Хочете підтвердження й відновлення пароля поштою — підключіть безкоштовний SMTP, наприклад Resend, у **Authentication → Emails → SMTP Settings**, тоді це можна знову ввімкнути.)
   - Minimum password length: 8.
5. **Authentication → Multi-Factor** (або **Sign In / Providers → Multi-Factor Authentication**): переконайтеся, що **TOTP (App Authenticator)** увімкнено. Зазвичай він увімкнений за замовчуванням.
6. **Authentication → URL Configuration**:
   - Site URL: `https://<ваш-логін>.github.io/portfolio-builder/`
   - Redirect URLs: додайте той самий адрес і `http://localhost:8790/` (для локальної перевірки).
7. **Project Settings → API Keys** (або **Data API**): скопіюйте
   - **Project URL** (вигляд `https://xxxx.supabase.co`)
   - **anon public** ключ (або **Publishable key** `sb_publishable_…`).

   Ці два значення публічні: їх можна дати Claude, і вони потраплять у файл `js/config.js`.
   **Ніколи не копіюйте `service_role` / `secret` ключ** — його не можна ні на сайт, ні в чат.

## 2. GitHub (≈5 хвилин)

1. Репозиторій має бути **Public** (GitHub Pages безкоштовний лише для публічних). У ньому немає жодних ваших даних: лише код і денні ціни.
2. Щоб Claude міг створити репозиторій і завантажити код, потрібен вхід у GitHub CLI. Ви запускаєте в терміналі:

   ```bash
   ~/bin/gh auth login --web --git-protocol https
   ```

   і підтверджуєте код у браузері. (Claude спершу попросить дозволу завантажити офіційний GitHub CLI.)
3. Далі Claude сам: створює репозиторій `portfolio-builder`, завантажує код, вмикає **Pages** (гілка `main`, папка `/`) і запускає перший збір цін.

## 3. Перевірка

- Відкрийте сайт, створіть акаунт, пройдіть анкету.
- **Акаунт → Увімкнути 2FA**, відскануйте QR у Google/Microsoft Authenticator, введіть код.
- Вийдіть, увійдіть з телефона: має попросити код і показати той самий портфель.

## Що працює саме

- **Ціни**: GitHub Actions (`.github/workflows/prices.yml`) щобудня о 22:30 UTC бере ціни закриття з Yahoo Finance і записує `data/market.json`. Безкоштовно, без ключів.
- **Supabase не «засинає»**: той самий щоденний запуск робить запит до бази, бо безкоштовний проєкт ставиться на паузу після 7 днів без активності.
- Запустити збір цін вручну: GitHub → репозиторій → **Actions → Daily prices → Run workflow**.

## Корисне

- Список користувачів: Supabase → **Authentication → Users**. Тут же можна видалити акаунт або скинути пароль, якщо друг його забув (поки не підключено SMTP).
- Друг загубив телефон з 2FA: **Authentication → Users → користувач → Factors** → видалити фактор.
- Безкоштовний тариф Supabase: до 50 000 активних користувачів на місяць і 500 МБ бази — для друзів із запасом.
