# FITR8 Premium

Decided 2026-11-19 (replaces the 2026-10-13 plan of ₹199/month). **Since 2026-12-05 Premium is sold
in two places** (reverses the 2026-12-02 "the app sells nothing"):

- **The website** (fitr8.com/premium, Razorpay subscriptions: UPI AutoPay or card): ₹189/month,
  ₹1,999/year. About 2.4% in fees.
- **The phone app** (straight through the App Store and Google Play, no middleman since 2026-12-06):
  ₹219/month, ₹2,299/year, set in the store consoles. The stores take 15% (Apple Small Business Program, Google Play subscriptions), so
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
  and source (`STORE` = App Store / Google Play, `WEB` = Razorpay, `TEST`); each source writes only its own row,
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
  and tests: `packages/domain/src/billing` (`dailyLimits`, `isPro`, `bestAccess`, `appleState`,
  `googleState`).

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
- Store purchases: see "Buying (app)" below; they write the `STORE` row.

## Buying (app: App Store and Google Play, direct, 2026-12-06)

No RevenueCat or other middleman: the app uses StoreKit 2 / Google Play Billing (expo-iap), the API
uses Apple's App Store Server API + Server Notifications V2 (`@apple/app-store-server-library`) and
the Google Play Developer API + real-time developer notifications (Pub/Sub push).

```
App: GET /api/billing/store → {ios, android, accountToken}   (sells only if the API can check this store)
     requestPurchase(appAccountToken / obfuscatedAccountId = accountToken)
     every purchase event → POST /api/billing/store/purchase {platform, signedTransaction | purchaseToken}
     → 200 {status, billing}: finishTransaction (not while PENDING); 409/422: finish; 5xx/offline: keep it,
       sent again on the next launch (iOS replays unfinished transactions; Android: unacknowledged)
API: verify (Apple JWS chain to Apple Root CA G3, bundle id, app Apple ID) → re-read the store
     (App Store Server API Get All Subscription Statuses / subscriptionsv2.get) → store_subscriptions
     → acknowledge (Google, once paid) → entitlements STORE row
Apple → POST /api/billing/apple {signedPayload}     (signed; dedupe notificationUUID; 5xx → Apple retries)
Google → Pub/Sub push → POST /api/billing/google    (Google-signed ID token: audience + service account;
     dedupe messageId; other package / garbage acked; 5xx → redelivered)
App open: GET /api/billing re-reads due rows (period over, unacknowledged, > 3 h old; waits ≤ 1.5 s)
Worker (hourly): the same for all users (up to 1,000 rows) + Google voided purchases (refunds, chargebacks)
```

- **The store is the only truth.** Every nudge (the app, a notification, a due date, the sweep)
  re-reads the subscription from the store's API, so order, duplicates and missed notifications
  don't matter; a slower, older read never overwrites a newer one (`storeUpdatedAt`).
- **States** (domain `StoreStatus`, `store.ts`): ACTIVE (paid or trial; `willRenew`), GRACE (charge
  failed, Premium kept until the store's grace period ends), BILLING_RETRY / ON_HOLD (still failing:
  Premium off, back when a charge succeeds), PAUSED (Google), PENDING (payment not through: nothing
  until it is), EXPIRED, REVOKED (refund / chargeback: off at once; Apple refund reversal brings it
  back), REPLACED (Google: a plan change or resubscribe made a new purchase token). Turn on **Billing
  grace period** in both consoles (the 2026-12-05 default: grace keeps Premium).
- **Ownership:** every purchase carries the account's token (`store_account_tokens`, a random UUID:
  Apple `appAccountToken`, Google `obfuscatedAccountId`; no personal data). The account named by the
  token owns the subscription; without one (offer codes, bought outside the app) it stays with its
  owner, else goes to the first account that sends it; Google plan changes inherit from the linked
  purchase. Another account sending it gets **409** "belongs to another FITR8 account": one store
  subscription unlocks one account, never shared or silently moved. Resubscribing from another
  account (a new token on the latest transaction) moves it to the account that paid. A **closed**
  account (deletion requested, inside its 30 days) owns nothing: the next account to send the
  purchase (Restore, or a new purchase) takes it at once; if nobody does, the rows stay with the
  closed account, so a support restore gets them back. Erasing an account frees its subscriptions.
- **Sandbox** purchases (TestFlight, App Review, Play license testers) are accepted in production,
  as Apple requires for review; rows record `environment`.
- **No double charges:** the app hides buying while Premium; when store Premium turns on, website
  subscriptions stuck retrying a failed charge are cancelled (`WebBillingService.endRetrying`). The
  other way round, the website refuses to subscribe (409, `details.storeStatus`) while a store
  subscription can still charge by itself: BILLING_RETRY / ON_HOLD ("waiting on a payment: update
  it in the store or cancel there"), PAUSED, PENDING. Once it is EXPIRED / REVOKED the website sells.
- **Missed notifications:** a live row not read for 3 h is re-read by the hourly sweep, so a refund
  whose notification never arrived ends Premium within about 4 h (Google refunds also come from the
  voided-purchases list each sweep).
- **Plan changes:** in the store's own subscription page ("Manage subscription"). Apple: both
  products in one group (upgrade at once, downgrade at renewal: `nextPeriod`). Google: one product
  `fitr8_pro`, base plans `monthly` / `yearly`, so Play's page can switch.
- Code: `apps/api/src/modules/billing/store-billing.service.ts` (owns `store_subscriptions`,
  `store_account_tokens`), `store-notifications.service.ts`, `store-sweep.service.ts`, ports
  `apple-store.ts`, `google-play.ts`, `pubsub-push.ts` (fakes in `apps/api/test/support/`).
  Tests: `apps/api/test/store-billing.e2e.spec.ts` (every state and ownership case),
  `apple-store.spec.ts` (Apple's verifier against a test CA with Apple's OIDs), `google-play.spec.ts`,
  `packages/domain/src/billing/store.test.ts`.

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
  then Restore · Terms · Privacy · Not now. Prices and the trial come from the store (StoreKit /
  Play Billing), never from code; the trial shows only when this store account can still get it.
- **Buying** (`lib/purchases.ts`): the purchase goes to the server and the screen unlocks only when
  the server says Premium. A charge the server hasn't confirmed yet shows "Payment received. Premium
  is turning on" and swaps Buy for "Check again", so nobody pays twice. Pending payments (Ask to Buy,
  a Google Play UPI / cash payment) show a waiting note. A store account whose subscription belongs to
  another FITR8 account gets "belongs to another FITR8 account".
- **Purchases that finish later** (renewals, approvals, the app closed mid-purchase): one listener for
  the app's life sends every purchase event to the server; after sign-in the app sends what the store
  holds that the server may not know (unacknowledged Google purchases; everything when the server
  says Free). Signed out, purchases are neither sent nor finished.
- **Restore** asks the store for this store account's purchases and sends them.
- **Profile:** a store payment problem shows on the plan card (grace: "Payment problem: update it in
  … to keep Premium"; on hold / retrying / paused / pending) with "Manage subscription".
- **Builds without the store module** (Expo Go, web preview) or while the API can't check this store:
  no buying; the Premium screen shows the plan and "Check again".
- **Native change (2026-12-06):** expo-iap (StoreKit 2 / Play Billing 8) needs new store builds; the
  app version is 0.7.0 so OTA updates never reach older binaries. Android is pinned to Google Play
  (`app.json` expo-iap `android.store: "play"`).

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

### In-app purchase (App Store / Google Play, direct since 2026-12-06)

Full click-by-click steps: docs/STORE.md "In-app purchases".

1. **Apple:** join the **App Store Small Business Program** (15% instead of 30%). Paid Apps
   agreement, tax and banking complete. App Store Connect → the app → Subscriptions → group
   "FITR8 Premium" → `fitr8_pro_monthly` (₹219) and `fitr8_pro_yearly` (₹2,299), each with a
   **30-day free trial** introductory offer, a display name, description and a review screenshot
   of the Premium screen; **Billing grace period** on (16 days). Submit them **with** the app version
   that sells them.
2. **Apple keys:** Users and Access → Integrations → **In-App Purchase** key → download the `.p8`
   (once), note the key id and issuer id; App Information → **Apple ID** (a number). Run
   `infra/gcp/setup.sh` (asks for them; secrets `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID`,
   `APPLE_IAP_PRIVATE_KEY`; repo variables `APPLE_APP_APPLE_ID`, `APP_STORE_IAP_ENABLED=true`).
3. **Apple notifications:** App Information → App Store Server Notifications → **Version 2**,
   Production and Sandbox URL `https://api.fitr8.com/api/billing/apple`.
4. **Google:** Play Console → Monetize → Subscriptions → product **`fitr8_pro`** with base plans
   **`monthly`** (₹219, auto-renewing, 1 month) and **`yearly`** (₹2,299, 1 year), each with a
   30-day free-trial offer (eligibility: new customer acquisition); **grace period** on. Payments
   profile complete.
5. **Google keys and notifications:** `GOOGLE_PLAY=1 infra/gcp/setup.sh` creates the Pub/Sub topic
   `play-rtdn`, its push subscription to `https://api.fitr8.com/api/billing/google` (signed as
   `play-rtdn@<project>`) and sets `GOOGLE_PLAY_ENABLED=true`. Then Play Console → Monetization setup
   → real-time developer notifications → topic `projects/fitlens-prod/topics/play-rtdn` → "Send test
   notification"; Users and permissions → invite the API's service account
   (`fitlens-api@fitlens-prod.iam.gserviceaccount.com`) with "View financial data" and "Manage orders
   and subscriptions".
6. **Builds:** new iOS and Android store builds of 0.7.0 (expo-iap). The app sells only once the API
   says the store is connected, so builds can ship before the keys.
7. **Team testing (₹0, instead of the website's ₹1):** iPhone: TestFlight builds buy in Apple's
   sandbox (no money, renewals every few minutes). Android: Play Console → Settings → License
   testing → add the team Gmail addresses; their purchases are free test purchases. Test: buy
   monthly, buy yearly, cancel, restore on a second phone, sign out and in as another account (409),
   website + app on one account (website must refuse), refund, a declined card (grace → hold).
8. **App Review:** give the reviewer a free demo account (docs/STORE.md); sandbox purchases work
   for them. The Premium screen must show price, period, trial and renewal before the button
   (it does), and link Terms (EULA) and Privacy (it does).
