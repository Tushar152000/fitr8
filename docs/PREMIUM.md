# FITR8 Premium

Decided 2026-11-19 (replaces the 2026-10-13 plan of ₹199/month). **Since 2026-12-05 Premium is sold
in two places** (reverses the 2026-12-02 "the app sells nothing"):

- **The website** (fitr8.com/premium, Razorpay subscriptions: UPI AutoPay or card): ₹189/month,
  ₹1,999/year. About 2.4% in fees.
- **The phone app** (App Store / Google Play through RevenueCat): ₹219/month, ₹2,299/year, set in the
  store consoles. The stores take 15% (Apple Small Business Program, Google Play subscriptions), so
  the higher price keeps about the same per sale.

Whatever is bought unlocks the same FITR8 account everywhere. The app never mentions the website or
its prices (Apple 3.1.1 / 3.1.3, Google Play payments policy); the website and emails may say the
web price is lower. No dark patterns: "Not now" is always visible, cancelling is the store's own
page (Apple 3.1.2 and 5.6, Google Play subscriptions policy, India's 2023 Dark Patterns Guidelines).

## Plans (what users see)

### Free · ₹0 forever

Essential fitness tracking for everyone.

- **Food:** type what you ate, calories and macros, unlimited saved meals
- **Workout:** log sets, reps and weights, unlimited workout history, personal records (PRs)
- **Progress:** weight, body progress and water tracking
- **Reminders:** water and meal reminders, plus up to 3 of your own
- **Health apps:** connect Apple Health or Health Connect (steps, heart rate, BMI, SpO2, sleep, recovery)

### FITR8 Premium · ₹189/month or ₹1,999/year on the website; ₹219 / ₹2,299 in the app

More intelligence. Better guidance. Smarter fitness. Everything in Free, plus:

- **Scan your food:** barcode scanning, AI photo scanning (meals and nutrition labels)
- **AI Coach:** your personal nutrition and training coach
- **Personalised workouts:** a weekly plan built for your goal, adjusted every day
- **Insights and reports:** detailed weekly reports, monthly progress reports, health insights
  from Apple Health / Google Fit
- **Unlimited reminders**
- **Data export:** full reports to download

Yearly is about ₹167/month (save ₹269). **30-day free trial** (was 7 days until 2026-12-01), then ₹189/month or ₹1,999/year.
(Prices raised 2026-12-01 from ₹149/month and ₹1,499/year; the website shows ~~₹199~~ and ~~₹2,400~~ as reference prices.)
Cancel anytime; trial eligibility and renewal terms apply.

## Rules (what the code enforces)

| What                                        | Free                                                                                | Premium                     |
| ------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------- |
| AI photo scans (meal + label)               | none                                                                                | 10 a day                    |
| Barcode scanning                            | none                                                                                | ✓                           |
| AI Coach messages                           | none                                                                                | 40 a day                    |
| Workout tab (weekly plan, runs, yoga, logs) | read-only preview: this week, first 2 exercises per gym day; no starting or logging | ✓                           |
| Custom reminders                            | 3                                                                                   | unlimited (fair-use cap 50) |
| Weekly / monthly reports                    | basic week view                                                                     | detailed                    |
| Data export                                 | by email on request (free copy of all data, a user right)                           | CSV download in the app     |
| Health app connection                       | ✓                                                                                   | ✓ + insights                |

- **Every Premium feature opens the same Premium info screen** in the app when a free user taps it
  (barcode, photo scan, coach, workout plan, 4th reminder, insights, reports): what Premium
  includes, nothing to buy. Bought on the website, it unlocks in the app at once.
- **No first-login paywall** in the app (since 2026-12-02).
- **Profile:** the plan and its state. Free: "Get Premium" (the Premium screen). Premium bought in
  this phone's store: "Manage subscription" (the store's page). Website Premium: no link (it's
  managed on the website, which the app never points to).
- **One Premium per account, from any source (2026-12-05):** `entitlements` has one row per user
  and source (`STORE` = RevenueCat, `WEB` = Razorpay, `TEST`); each source writes only its own row,
  so a store refund never ends website Premium and the other way round. The plan is the best row
  (`bestAccess`: active first, lifetime, then the one lasting longest).
- **No double charges:** the app hides buying while the account is Premium (any source); the
  website refuses a new subscription (409 "You already have FITR8 Premium through Google Play.")
  while app Premium still renews, and when it's ending the website plan's first charge is the day
  it ends. Deleting the account cancels website subscriptions; the app tells a store subscriber to
  cancel in the store first (only Apple / Google can).
- **Daily limits (2026-12-04):** a "day" is a usage window (`usage_windows`, `UsageWindowsService`)
  that opens with the first scan or message and resets at the user's next local midnight as it was
  when the window opened. Changing timezone (welcome back, onboarding, `PATCH /profile/timezone`)
  or deleting chats never resets it. A use is reserved atomically before the AI runs (parallel
  requests can't pass the limit); a scan is given back when the photo isn't food or a label, or
  when our read fails. `GET /usage` and the coach's "messages left" read the window.
- **Every workout is Premium (2026-12-05):** free users see this week's plan as a read-only preview;
  starting or logging any session (`POST /workouts/logs`, `POST /training/logs`) is Premium (402),
  and the app shows "Part of Premium" instead of Start. No free sample session any more.
  `GET /workouts/today` stays readable for the Today card.
- **Always on:** the rules above apply to every user in every environment; there is no switch. Rules
  and tests: `packages/domain/src/billing` (`dailyLimits`, `isPro`, `accessFromEvent`).

## Buying (website, Razorpay)

- **Where:** `/premium` on the website (`apps/web/src/app/(marketing)/premium/`). Every "Get
  Premium" on the site links there. Signed out: the plans and "Log in to continue"
  (`/login?next=/premium`; Google, or **Sign in with Apple** on the web for people who signed up on
  iPhone with Apple). Signed in: their plan, the plan picker, Razorpay Checkout, cancel, payments.
- **Prices:** ₹189/month, ₹1,999/year (`WEB_PRICES_PAISE`, `@fitr8/domain/billing` `razorpay.ts`),
  always set by the API, never by the page.
- **Free trial:** 30 days on a first subscription, once per account (`trialEligible`): the
  subscription is created with `start_at` = now + 30 days; Checkout sets up the mandate (Razorpay's
  small refundable auth); first charge on day 31. Cancelling during the trial keeps the free days.
- **Team ₹1:** accounts whose **verified** sign-in email is in `BILLING_TEAM_EMAILS` (default:
  divyam070707@gmail.com, aman123ktr@gmail.com, chauhantushar538@gmail.com, mukund102.ms@gmail.com)
  pay ₹1 for any plan, charged at once (no trial), as real Razorpay payments (₹1 plans are created
  automatically). Checked on the server only (`isTeamMember`).
- **Lock when due:** Premium lasts until the paid period ends (`current_end`). A failed renewal
  (`pending` / `halted`) locks Premium at once until a payment succeeds; no grace period. Paying
  again on `/premium` first ends the unpaid subscription, so nobody is charged twice.
- **Cancel:** on `/premium` → no more charges (`cancel_at_cycle_end`), Premium until the period
  ends. **Deleting the account** cancels every live subscription first (refused with 502 if
  Razorpay can't be reached, so a closed account is never charged).
- **Payments ledger:** `razorpay_payments` (id, amount, date, method, subscription); kept after
  account deletion (user id stays as a bare id) for tax records; shown on `/premium`.
- **No test purchases in production** (`BillingService.testPurchases` is false when
  `APP_ENV=production` or any real billing is configured), and test-purchase entitlements (store
  TEST) stop counting once payments are live.

## How it works

```
Web /premium → GET /api/billing/web (prices for this user, trial, plan, payments)
            → POST /api/billing/web/subscribe {period} → Razorpay subscription (plan created once per price)
            → Razorpay Checkout (UPI AutoPay / card) → POST /api/billing/web/verify {ids, signature}
API: HMAC(payment|subscription, key secret) ok + the subscription is the caller's → re-reads it from
     Razorpay → razorpay_subscriptions + payments → entitlements (store RAZORPAY)
Razorpay → POST /api/billing/razorpay (webhook, X-Razorpay-Signature over the raw body, every
     subscription.* event; deduped by X-Razorpay-Event-Id) → re-reads the subscription
App / site open: GET /api/billing re-reads any subscription that is due (trial or period over),
     stale (> 1 day) or an unfinished checkout; POST /api/billing/refresh re-reads all live ones
```

- Rules (pure, tested): `packages/domain/src/billing/razorpay.ts` (`accessFromSubscription`:
  created → nothing; authenticated → the trial; active → until `current_end`; pending/halted/paused
  → locked now; cancelled → what was paid/trial; completed/expired → last period).
- API: `modules/billing/web-billing.service.ts` (owns `razorpay_plans`, `razorpay_subscriptions`,
  `razorpay_payments`; writes `entitlements`), `razorpay.ts` (REST port, `RazorpayClient`), routes in
  `billing.controller.ts`. e2e: `apps/api/test/billing-web.e2e.spec.ts` (fake Razorpay).
- `/api/me.plan`, `/api/billing` (adds `webStatus`: trial | active | cancelling | due | ended),
  `/api/usage`, and every quota read the same entitlement. A Premium feature on the free plan
  returns **402** `{ reason: "pro_required", feature }`.
- Store purchases: RevenueCat webhook `POST /api/billing/revenuecat` and `POST /api/billing/refresh`
  (re-reads RevenueCat with `REVENUECAT_SECRET_KEY`) write the `STORE` row (`BillingService.apply`).

## Not built yet (to tackle one by one)

- [x] **Workout tab is Premium** (2026-11-24, spec "Workout unlock" 16–16d): `/api/workouts/*`
      (gym session engine) stays open for the briefing and the coach.
- [x] **Free taste of the Workout tab** (2026-11-28, replaces the locked 16a screen): free users set
      up training and see this week as a preview (`TrainingWeekDto.preview`): every day's title,
      minutes and status; gym days list their first 2 exercises (`lockedExercises` counts the rest);
      no recovery. Since 2026-12-05 no sample session and no logging (every workout is Premium). Other weeks return 402 `workouts`. Rules in `@fitr8/domain/training`
      `free-preview.ts`.
- [ ] **Log your own workout** for free users: pick exercises and enter sets, without the Premium plan.
- [ ] **Workout history** screen (unlimited, all past sessions).
- [ ] **Personal records (PRs)** per exercise.
- [x] **Apple Health and Health Connect** connection (free): docs/HEALTH.md.
- [ ] **Health insights** from that data (Premium).
- [ ] **Detailed weekly reports** and **monthly progress reports** (Premium): define contents first.
- [ ] **Formatted report export** (Premium), beside the free CSV.

## App

- **Premium screen** (`app/pro.tsx`, `lib/use-premium-screen.ts`, `components/premium/info/`): what
  Premium adds (the feature the user tapped first), the plan picker (yearly picked first, with its
  per-month price and saving), one button ("Start your 30-day free trial" or "Get Premium · price"),
  the terms the stores require under it (price, period, trial, auto-renewal, where to cancel),
  then Restore · Terms · Privacy · Not now. Prices come from the store (RevenueCat offering
  `default`), never from code.
- **After paying:** the app asks the API to re-read the store (`POST /api/billing/refresh`, up to 4
  tries over ~10 s) and unlocks only when the server says Premium. A charge the server hasn't seen
  yet shows "Payment received. Premium is turning on" and swaps Buy for "Check again", so nobody pays
  twice. Pending payments (Ask to Buy, a Google Play UPI / cash payment) show a waiting note.
- **Purchases that finish later** (renewals, approvals, the app closed mid-purchase): `lib/purchases.ts`
  checks RevenueCat on every app start and listens for updates; if the store says Premium but the
  plan says Free, it asks the server to re-read and refetches everything gated.
- **Sign-out** logs the purchaser out of RevenueCat so the next person on the phone doesn't inherit
  Premium. **Restore** re-links the store account's purchase to the signed-in FITR8 account.
- **Builds without store keys** (Expo Go, web preview): no buying; the Premium screen shows the
  plan and "Check again".
- **Android:** the Google Play billing permission is no longer blocked (`app.json`, 2026-12-05):
  Google Play purchases need a **new Android store build**. iPhone builds already include the SDK.

## Setup (once, by you)

1. **Razorpay account** (razorpay.com): finish KYC and activate **Subscriptions**; the website
   must show Terms, Privacy, refund and cancellation terms (Terms §6), contact details and prices
   (all on fitr8.com). Enable UPI AutoPay and cards for recurring payments.
2. **API keys:** Dashboard → Account & Settings → API keys → generate **Live** keys. Store them with
   `infra/gcp/setup.sh` (asks for `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`, generates
   `RAZORPAY_WEBHOOK_SECRET` and prints it) and it sets the GitHub variable `RAZORPAY_ENABLED=true`.
   Plans are created by the API itself on the first checkout; nothing to set up in the dashboard.
3. **Webhook:** Dashboard → Webhooks → Add: URL `https://api.fitr8.com/api/billing/razorpay`,
   secret = the generated `RAZORPAY_WEBHOOK_SECRET`, events: all `subscription.*`.
4. **Sign in with Apple on the website:** Apple Developer → Identifiers → Services IDs → new (e.g.
   `com.fitr8.web`), enable Sign in with Apple, primary App ID `com.fitr8.app`, domain
   `www.fitr8.com`, return URL `https://www.fitr8.com/login`. Set the GitHub variable
   `APPLE_SERVICES_ID` to it (uses the existing Apple key secrets).
5. **Deploy** (merge to main). Test with a team account (₹1, real), then a normal account in
   Razorpay test mode locally (`rzp_test_…` keys in `.env`; production refuses test keys).
6. **Optional:** `BILLING_TEAM_EMAILS` env to change the ₹1 accounts.

### In-app purchase (App Store / Google Play, since 2026-12-05)

1. **Apple:** join the **App Store Small Business Program** (15% instead of 30%). Paid Apps
   agreement, tax and banking complete. App Store Connect → the app → Subscriptions → group
   "FITR8 Premium" → `fitr8_pro_monthly` (₹219) and `fitr8_pro_yearly` (₹2,299), each with a
   **30-day free trial** introductory offer, a display name, description and a review screenshot
   of the Premium screen. Submit them **with** the app version that sells them.
2. **Google:** Play Console → Monetize → Subscriptions → the same two ids, base plans monthly /
   yearly (₹219 / ₹2,299), a 30-day free-trial offer. Payments profile complete.
3. **RevenueCat** (app.revenuecat.com): project FITR8 → iOS app (`com.fitr8.app`, App Store Connect
   in-app purchase key) and Android app (Play service-account JSON) → entitlement **`pro`** with both
   products → offering **`default`** with a Monthly and an Annual package.
4. **Webhook:** RevenueCat → Integrations → Webhooks → URL `https://api.fitr8.com/api/billing/revenuecat`,
   Authorization header = a long random string.
5. **API secrets** (Secret Manager, `infra/gcp/setup.sh`): `REVENUECAT_WEBHOOK_AUTH` (that string)
   and `REVENUECAT_SECRET_KEY` (RevenueCat → API keys → secret `sk_…`; **required**: the app's
   "Payment received → Premium on" check re-reads RevenueCat with it). GitHub variable
   `REVENUECAT_ENABLED=true` mounts them.
6. **App keys** (EAS environment variables for `preview` and `production`):
   `EXPO_PUBLIC_REVENUECAT_IOS_KEY` (`appl_…`), `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` (`goog_…`).
   Public SDK keys, safe in the app. Then a **new Android store build** (billing permission) and an
   OTA update or build for iPhone.
7. **Team testing (₹0, instead of the website's ₹1):** iPhone: TestFlight builds buy in Apple's
   sandbox (no money, renewals every few minutes). Android: Play Console → Settings → License
   testing → add the team Gmail addresses; their purchases are free test purchases. Test: buy
   monthly, buy yearly, cancel, restore on a second phone, sign out and in as another account,
   website + app on one account (website must refuse), refund.
8. **App Review:** give the reviewer a free demo account (docs/STORE.md); sandbox purchases work
   for them. The Premium screen must show price, period, trial and renewal before the button
   (it does), and link Terms (EULA) and Privacy (it does).
