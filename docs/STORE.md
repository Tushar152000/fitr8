# Releasing the FITR8 app (App Store + Google Play)

The app is `apps/mobile` (Expo SDK 57, EAS Build). Bundle id / package: **`com.fitr8.app`** (permanent
once published). Production talks to `https://www.fitr8.com` (`eas.json`).

## 0. Ready in the code

| Store requirement                               | Where                                                                                                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Sign in with Apple next to Google (Apple 4.8)   | iOS login screen; `POST /api/auth/apple` (identity token + nonce, `apps/api/.../apple/`)                                                         |
| In-app account deletion (Apple 5.1.1(v))        | Profile → Delete account; deletes account records, attempts photo cleanup and revokes Sign in with Apple                                         |
| Privacy policy and terms, in the app and public | `https://www.fitr8.com/privacy`, `/terms`; linked from login, Profile, website footer                                                            |
| Purpose strings                                 | Camera, photo library, and microphone + speech recognition for talking to the coach (`expo-speech-recognition` plugin in `app.json`, 2026-11-27) |
| Encryption export question                      | `usesNonExemptEncryption: false` (standard HTTPS only)                                                                                           |

## 1. Accounts (once)

- **Apple Developer Program** ($99/year): developer.apple.com/programs. Individual ≈ 1–2 days;
  organisation needs a D-U-N-S number.
- **Google Play Console** ($25 once): play.google.com/console, with identity verification.

## 2. Sign in with Apple setup (once, before the first iOS build)

1. developer.apple.com → Certificates, IDs & Profiles → **Identifiers** → `com.fitr8.app` → enable
   **Sign in with Apple** (EAS creates the identifier on the first build if it doesn't exist).
2. **Keys** → new key → **Sign in with Apple** → primary App ID `com.fitr8.app` → download
   `AuthKey_<KEY_ID>.p8` (downloadable once).
3. Production API settings (Cloud Run → Edit & deploy new revision; keep the key in Secret Manager):

| Variable            | Value                                          |
| ------------------- | ---------------------------------------------- |
| `APPLE_CLIENT_ID`   | `com.fitr8.app`                                |
| `APPLE_TEAM_ID`     | your 10-character Team ID (Membership details) |
| `APPLE_KEY_ID`      | the key's 10-character id                      |
| `APPLE_PRIVATE_KEY` | contents of the `.p8` file (Secret Manager)    |

With `APPLE_CLIENT_ID` set the API refuses to boot in production without the other three
(account deletion must be able to revoke Apple sign-ins). `GET /api/auth/providers` then returns
`apple: true` and the iOS app shows **Continue with Apple**.

## 3. Build and submit

```bash
cd apps/mobile
npx eas-cli@latest build --platform all --profile production
npx eas-cli@latest submit --platform ios      # → App Store Connect / TestFlight
npx eas-cli@latest submit --platform android  # → Play Console (needs a service account key)
```

EAS manages signing (iOS certificates/profiles, Android keystore). JS-only changes later ship with
`eas update` (the `app-update` job of `ci-cd.yml`, after the API is live); native changes need a new build
(Actions → CI/CD → Run workflow → "Store build") + review.
With `runtimeVersion: appVersion`, a native change (new native module, plugin or permission) must
also bump `version` in `apps/mobile/app.json`; otherwise the next update reaches older builds
that lack the native code and can crash them. 0.2.0 added `react-native-purchases` (Pro).

## 4. Google Play

1. Create the app (name, default language, app, free).
2. **Closed testing first**: personal developer accounts created after Nov 2023 must run a closed
   test with **≥ 12 testers for 14 continuous days** before applying for production.
3. Store listing (§6), **Data safety** (§7), content rating questionnaire, target audience
   **18+** (or 13+ with the under-18 rules), Health apps declaration (fitness and nutrition, not
   medical), App access (§5).
4. Apply for production → review (usually a few days).

## 5. Reviewer access

- **Apple:** reviewers can tap **Continue with Apple** with their own Apple ID and complete
  onboarding. Add to Review Notes: "Sign in with Apple or Google. After a 4-step onboarding the
  app shows today's targets. Photo meal scanning needs a real meal photo; typing a meal (e.g. '2
  roti, 1 bowl dal') works without one. Photo, barcode and label scanning, the AI coach and workouts are FITR8 Premium features; free accounts see what they do and can buy Premium (monthly or yearly auto-renewing subscription, 30-day free trial) from any locked feature or Profile → Get Premium. Sandbox purchases work; Restore is on the Premium screen."
- **Google Play (App access):** create a Google account just for reviewers (e.g.
  `fitr8.review@gmail.com`, no 2-step verification, strong password), sign in once in the app and
  finish onboarding, then enter its email and password under App content → App access with the
  same notes as above. Keep it free of personal data.

## 6. Store listing (draft)

- **Name** (30): `FITR8: Calories & Workouts`
- **Apple subtitle** (30): `Snap meals. Hit your goal.`
- **Play short description** (80): `Snap your meal, see calories and macros, and get a training plan built for your goal.`
- **Keywords** (Apple, 100): `calorie counter,macro tracker,food diary,protein,diet,meal,gym,workout,weight loss,fitness,india`
- **Category:** Health & Fitness
- **Description:**

  > FITR8 turns your goal into daily calories, protein, carbs and fat, and helps you hit them.
  >
  > • Snap your plate: FITR8 finds the foods and portions, you confirm, it's logged. Unsure items are flagged for you to check.
  > • Type a meal in a line, scan a packaged food's barcode, or photograph its nutrition label.
  > • A weekly training plan for the gym, home or anywhere, with targets for every set.
  > • Water target and reminders, weekly check-ins, and a plan that adjusts to your real trend.
  > • An AI coach that knows your plan and your day.
  >
  > Built for Indian meals: roti, dal, rice, sabzi and more. FITR8 gives general fitness guidance, not medical advice.

- **Screenshots:** iPhone 6.9" (1320 × 2868) and Android phone; Today, photo scan, confirm, workout,
  progress. Play also needs a 1024 × 500 feature graphic.
- **Support URL:** `https://www.fitr8.com` · **Privacy policy URL:** `https://www.fitr8.com/privacy`

## 7. Privacy answers (from what the code collects)

Keep this table aligned with `/privacy`. Nothing is used for tracking or advertising; nothing is sold. AI requests may be processed by the configured OpenAI or Anthropic provider. In-app subscriptions (direct since 2026-12-06, no third party): the App Store / Google Play process the purchase; FITR8 stores the store's purchase id, plan, dates and status, linked to the FITR8 account (each purchase carries a random account code, no name or email). Apple App Privacy: add **Purchases → Purchase History**, linked to the user, purpose **App Functionality**. Play Data safety: **Financial info → Purchase history**, collected, app functionality, not shared for advertising. The in-product CSV export currently covers confirmed meal items and weigh-ins only; it is not a complete account export.

| Data                                                                                     | Collected                                                                                                                                                                | Linked to user | Purpose                               |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------- | ------------------------------------- |
| Name, email, user id (Google/Apple)                                                      | Yes                                                                                                                                                                      | Yes            | App functionality, account management |
| Phone number (optional, onboarding step 1)                                               | Yes                                                                                                                                                                      | Yes            | App functionality, account management |
| Health & fitness (body stats, goal, food, water, workouts, medical flag + optional note) | Yes                                                                                                                                                                      | Yes            | App functionality                     |
| Apple Health / Health Connect records the user allows (docs/HEALTH.md list)              | Yes                                                                                                                                                                      | Yes            | App functionality                     |
| Photos (meals, labels; only ones the user takes or picks)                                | Yes                                                                                                                                                                      | Yes            | App functionality                     |
| Other user content (typed meals, coach messages)                                         | Yes                                                                                                                                                                      | Yes            | App functionality                     |
| Location, contacts, ads id                                                               | No                                                                                                                                                                       | –              | –                                     |
| Microphone / audio (coach voice input)                                                   | No (audio is turned into text by the phone's own speech service, Apple or Google, and never reaches FITR8's servers; only the resulting text is sent as a coach message) | –              | –                                     |
| Product interaction (screens viewed, coarse events), device/app info                     | Yes*                                                                                                                                                                     | Yes (FITR8 id) | Analytics                             |
| Crash SDKs                                                                               | None                                                                                                                                                                     | –              | –                                     |

\* Only in builds with Firebase configured (`docs/ANALYTICS.md`): Firebase Analytics (Google), no
advertising ID (iOS `withoutAdIdSupport`, Android `AD_ID` permission blocked), no health values in
events. Apple: **Usage Data → Product Interaction** and **Diagnostics/Other: Device ID = No**,
purpose **Analytics**, linked to the user, **not** used for tracking (no ATT prompt needed). Play
Data safety: **App activity → App interactions** and **Device or other IDs** (Firebase app
instance id), purpose Analytics, collected, not shared for advertising. Without Firebase configured
the row is "No".

- Play Data safety: data is **encrypted in transit**; users can **request deletion** (in-app);
  service providers process data to run the service. Confirm the final provider list and the
  applicable store disclosure answers against the actual production configuration before release.
- Apple App Privacy: "Data Linked to You" for the rows above; **Data Used to Track You: none**.

Health apps: Play **Health apps declaration** and HealthKit review notes are in `docs/HEALTH.md`.

## 8. Before submitting

- [ ] Privacy policy and terms reviewed by you (and ideally a lawyer); FAQ/landing claims signed off.
- [ ] Production API has the Apple settings (§2); `GET https://www.fitr8.com/api/auth/providers` → `apple: true`.
- [ ] Google OAuth consent screen **published** (Testing mode caps sign-in at 100 test users).
- [ ] Reviewer Google account created and onboarded (§5).
- [ ] Test on a real iPhone via TestFlight: Continue with Apple, Google, photo scan, delete account.

## 9. In-app purchases (FITR8 Premium, direct, 2026-12-06)

How it works and every rule: docs/PREMIUM.md "Buying (app)". The app sells only when the API says
the store is connected (`GET /api/billing/store`), so builds can ship before any of this.

**App Store Connect**

1. Agreements, Tax, and Banking: **Paid Apps** agreement active. Join the **Small Business Program**.
2. The app → Monetization → Subscriptions → create group **FITR8 Premium** → add
   `fitr8_pro_monthly` (1 month, ₹219) and `fitr8_pro_yearly` (1 year, ₹2,299). For each:
   display name, description, review screenshot (the Premium screen), Introductory Offer → **Free,
   1 month** (all territories). Subscription group → **Billing Grace Period: 16 days**, for all renewals.
3. Users and Access → Integrations → **In-App Purchase** → generate a key → download
   `SubscriptionKey_<id>.p8` (only once) → note **Key ID** and **Issuer ID**.
4. App Information → note the **Apple ID** (a number) → **App Store Server Notifications**: Version 2,
   Production URL and Sandbox URL both `https://api.fitr8.com/api/billing/apple`.
5. `APPLE_IAP_PRIVATE_KEY_FILE=~/Downloads/SubscriptionKey_<id>.p8 infra/gcp/setup.sh` (asks for the key
   id, issuer id and Apple ID; never paste the key in chat). Deploy. `infra/release-check.sh` checks it.
6. Users and Access → Sandbox → **Test Accounts**: one per teammate (an email that isn't an Apple ID).
7. Submit the two subscriptions **with** the 0.7.0 build (first time only).

**Google Play Console**

1. Payments profile complete (merchant account).
2. Monetize → Products → Subscriptions → create **`fitr8_pro`** → base plans **`monthly`**
   (auto-renewing, 1 month, ₹219) and **`yearly`** (auto-renewing, 1 year, ₹2,299) → on each, add an
   offer: free trial 30 days, eligibility **New customer acquisition** → activate. Grace period:
   on (7 days), account hold: on.
3. `GOOGLE_PLAY=1 infra/gcp/setup.sh` → creates the Pub/Sub topic and push subscription. Then
   Monetize → Monetization setup → **Real-time developer notifications**: topic
   `projects/fitlens-prod/topics/play-rtdn`, notifications for subscriptions and voided purchases →
   **Send test notification** (the API logs "Google Play test notification").
4. Users and permissions → Invite `fitlens-api@fitlens-prod.iam.gserviceaccount.com` → app permissions
   for FITR8: **View financial data**, **Manage orders and subscriptions**. (Permissions can take up to
   a day to apply; until then reads answer 403 and the app shows "can't reach Google Play".)
5. Settings → **License testing**: add the team Gmail addresses (free test purchases, fast renewals).
6. Upload the 0.7.0 build to internal testing (subscriptions can't be bought from a build without
   the billing permission).

**Test plan on devices** (TestFlight sandbox / Play license testers; sandbox renewals are minutes)

- Buy yearly with the trial → Premium at once; Profile shows "Free trial…"/renewal; buy button gone.
- Kill the app during the purchase sheet → reopen → Premium (the purchase is sent on launch).
- Airplane mode right after paying → "Payment received… turning on" → back online → Premium.
- Ask to Buy (iOS) / slow test card (Play "Test card, approves after a few minutes") → waiting note → Premium later.
- Cancel in the store → still Premium, "Premium until …"; let it lapse → Free.
- Declined renewal (Play test card "always declines"; Apple sandbox "fail to renew") → grace message →
  on hold / billing retry → Free with "Manage subscription" → fix → Premium.
- Restore on a second phone signed in to the same FITR8 account → Premium.
- Sign in to another FITR8 account on the same store account → Restore → "belongs to another FITR8 account".
- Switch plan in the store's subscription page (Play: base plan; Apple: other product) → plan updates.
- Refund (Play Console order → refund + revoke; Apple: sandbox refund request) → Free at once.
- Website + app on one account: the website refuses a second subscription.
