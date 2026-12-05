# Known issues and ship risks (hand-maintained)

Ranked. ✔ = re-read in code and confirmed. Remove an item (or mark FIXED with the commit) when it is fixed.
Baseline: HEAD 107c0ee, 2026-11-11.

## Blockers / high

- **v2 app needs the API deployed from the same `main` (2026-11-26).** The app reads new API fields (dashboard item `quantity`/`unit`/`grams`, progress `weeks`, profile extras, training). Against an older API it crashes on launch (`toFixed` in `components/meals/meal-slot-card.tsx` FoodRow, `find` in `components/home/weight-card.tsx:28`). Deploy only runs when CI on `main` is green: 0bdbc81 failed on prettier for `.claude/plans/figma-v2-ui.md`, so Deploy was skipped and the API stayed on 54be656. Fixed by PR #53 (formatting) + PR #54 (drop web-only `backdropFilter` in `scan-hint.tsx`). Ship API before app builds/OTA that depend on it.

1. FIXED (branch feat/ai-coach-knowledge, 2026-11-19): coach daily cap now counts only typed user messages (`text <> ''`), so tool_result rows no longer use up the limit; e2e "counts only typed messages".
2. ✔ **Auth cleanup never runs in prod.** `auth-cleanup.service.ts:33` skips `APP_ROLE=api`; prod runs only api. Sessions/codes/events grow forever; "90-day retention" false.
3. FIXED (uncommitted): OTA now runs as the last Deploy job, after the API, with `--environment` per channel (preview + production).
4. PARTLY FIXED (uncommitted, 2026-11-12): profile plan card + photo-scan limit sheet now show Pro only when `usage.paywall` and an SDK key; profile header pill reads `usage.plan`. Still open: label 402 and coach 429 have no Pro CTA; `pro.tsx` itself doesn't check `paywall` (only reachable from gated buttons).
5. FIXED (uncommitted, 2026-11-12): offline launch → `status: "offline"` + retry screen (`_layout.tsx` `OfflineStart`); only a 401 signs out.
6. **Rate-limit IP**: clients now hit the API directly through the HTTPS load balancer; verify `req.ip` is the client after deploy (`trust proxy` 1 vs LB + Google front end hops). Web SSR still forwards the browser's `x-forwarded-for`. Throttler + coach lock per instance (no Redis).
7. FIXED (uncommitted): Apple, RevenueCat, PAYWALL, min instances are repo variables + Secret Manager via setup.sh; verified by `infra/release-check.sh`.

## Medium

- **App Store review of web-only Premium (2026-12-02):** a non-reader app that unlocks web-bought Premium without offering IAP can be rejected under 3.1.3(b). Mitigation in code: the app shows no price/buy/link and the in-app Terms omit where it's sold (`inAppLegalDoc`). Fallback: Apple IAP via the dormant RevenueCat code.
- **Razorpay go-live (2026-12-02):** needs KYC + Subscriptions enabled + live keys + webhook (docs/PREMIUM.md Setup). Without keys `/premium` shows "opens soon" and production has no way to buy (test purchases are off in production).

- **iOS build with RN Firebase unverified (2026-11-13).** `app.config.ts` forces iOS `useFrameworks: "dynamic"` (RN Firebase v27 requirement; officially tested on Expo 58, we are on 57). Never built for iOS here (Linux); first EAS iOS build may fail in pods (worklets, purchases). Android release build verified.

8. 500s instead of 400: unvalidated `?date` (meals, dashboard), invalid onboarding timezone, workout plan find-then-create race (P2002; GET `/water` + `/workouts/today` in parallel), label save twice (duplicate Food / P2002), OFF timeout.
9. POST `/water` before onboarding inserts then 404s (also coach `log_water`).
10. HEIC accepted for upload but extractors can't read it. Presigned PUT unbounded size; `getImage` buffers before 10 MB check. Photos not deleted on meal delete.
11. Barcode hijack: unverified label-scan Food claims a barcode → everyone else gets not_found, permanent after account delete (`submittedById` no FK). OFF imports `isVeg: true` always.
12. Mobile: iOS keeps only 64 pending local notifications per app; water reminders schedule up to 49 one-offs, custom reminders up to 24 repeating alerts each (max 20 reminders) — heavy users can exceed it and iOS silently drops the rest (unverified on device). Custom reminders + barcode-in-photo never run on a real device here (only web preview + typecheck). Lunch/dinner reminders never delivered. OfflineBanner promises sync that doesn't exist. FIXED 2026-11-12 (uncommitted): purchase-then-refresh-failure shows "payment received" instead of an error; water reminders cancelled in `auth.tsx` `clear()`; invalidations after onboarding (all), check-in (plan, day), scans (`refreshDay` → usage); `history.tsx` empty guard.
13. Food visibility: `buildItem`/`logItems` with a `foodId` skip the unreviewed-label check that `quickAdd` has (saved meals check it, `saved-meals.service.ts:117`). Saved-meal items are snapshots: editing a Food row later doesn't re-price them.
14. FIXED (feat/ai-coach-knowledge): OpenAI coach keeps the chat's first message plus the last ~60 messages, cut at a typed message (`recentHistory` in `openai.gateway.ts`).
15. Sandbox purchases grant Pro in prod (intentional for App Review; TestFlight testers get real Pro).
16. Seed food values are placeholders (launch item) — the main accuracy limit: matched items take nutrition from these 32 rows.
17. Photo-meal latency (2026-11-11): model call dominates; also Cloud Run `min-instances=0` cold starts, 3 phone→server hops (upload-url, PUT to R2, POST /meals) plus a server R2 GET, no streaming (user sees nothing until the whole JSON is done), app re-fetches GET /meals/:id after a 201. Food-name "contains" matching (wrong dish/kcal) FIXED in this change.

## Low

18. UTC `ymd()` in web `draft.ts:31` + mobile `onboarding-draft.ts:35` → off-by-one before 05:30 IST.
19. Web: 401 redirect drops `?next`; `/login?error=` reflects text; no security headers (CSP/HSTS); landing store links may be build-time.
20. CSV export no formula-injection guard; DELETE /account doesn't clear cookie; Google `code` logged via URL.
21. Domain: macros can exceed kcal for heavy users at floor; recomposition phase flips on rounding; `ageFromBirthDate` local-time.
22. Unpinned: node:22-alpine, postgres:17, redis:7, minio untagged, `turbo@2`, `eas-version: latest`.
23. Duplicated logic mobile↔web/domain with no sync test.

- **Deploys report failure since 2026-11-11** (runs 43026714879, 43385844433, 43848848119): `changes`, images, migrate and `api` succeed; `web` fails at Vercel CLI "--token … contents are invalid" (`VERCEL_TOKEN` secret malformed), the change diff keeps comparing against 2026-11-10. FIXED on branch feat/barcode-templates-reminders: `app-update` now needs only `changes` + `api`, so OTA ships even while the web step fails. Still open: rotate `VERCEL_TOKEN`.

## Doc drift (code is truth; fix docs in the PR that touches the area)

ARCHITECTURE §3.6 "Google only" + "worker cleanup hourly"; §3.2 ownership table; §3.1 "every query validated"; §2 "domain 100% tested"; §3.4 "Redis lock". WEBSITE.md `/today`, desktop shell "built". DESIGN.md manifest start `/today`. PREMIUM.md "typing unlimited" (60/day), "paywall off hides prompts" (app doesn't). DEPLOY.md "full list". mobile README sign-in path and port.

19. Onboarding step 1 (2026-11-18, uncommitted): phone numbers are stored but never verified (no OTP), so they're user-claimed only. Flag emoji render as letters on Windows. Mobile step 0 + country sheet only typechecked/linted, never run on a device. `apps/mobile/src/lib/person.ts` is a hand copy of the domain file — drift risk. Edit-goal now drops waist/neck for weight goals, so those users' new body metrics carry no body-fat estimate. Privacy page + STORE.md list the phone; needs owner review before release. GET `/profile/phone-check` + the 409 reveal that a number has an account (signed-in only, no per-route rate limit). The AI coach reads no profile data (not injuries, medical flag or the new medical note) despite the onboarding copy implying they shape the plan.

- **Workouts + health (2026-11-24), unverified on device:** HealthKit/Health Connect adapters only typechecked (no device here); first EAS builds may need fixes. Play Health apps declaration must be approved before release builds get Health Connect data. Health deletions in the source app aren't mirrored. Big watch histories (HR) mean many sync requests on the first sync. Yoga flows and run plans need review by a certified coach (spec open question 3). `expo-doctor` flags 14 Expo packages behind patch versions (pre-existing).

- **Mobile refactor + API slimming (2026-11-25, branch refactor/mobile-quality-api-payloads, uncommitted):** ~20 screens split into `components/<area>/` + `lib/use-*.ts` and new motion (PressableScale, FadeIn, AnimatedRow, animated ring/bars, optimistic water) — typechecked/linted only, never run on a device or web preview; check press scale inside ScrollViews and Reanimated layout animations on web. API responses dropped fields no client reads (verified against the shipped 0.4.x JS too); any third-party/old client reading them would break. `isTrainingDay` (water target) is now read-only: in a new week before the Workout tab builds the plan, users with a training profile get the target from the stored training week's gym days (none stored → rest-day target). Still open: PUT `/meals/:id` and saved-meal items price any `foodId` without the label-scan visibility check (needs a product call: 404 vs estimate). Haptics (`expo-haptics`, added 2026-11-26) need a new store build; until then they no-op.
- (2026-11-28) Free Workout taste: the one-full-sample-session-a-week rule is enforced only in the app (the week DTO marks `sampleDate`; non-sample gym days hide "Start"). `/api/workouts/*` (focus-mode session engine) was already ungated for the briefing/coach, so a free client could start any gym session through it. Fixed 2026-12-04: POST `/workouts/logs` is 402 for free users except on the sample day (`/workouts/today` stays readable for the Today card).

## Support chatbot (feat/ai-chatbot, 2026-11-29)

- **Gemini key in production is opt-in.** `ci-cd.yml` mounts `GEMINI_API_KEY` and sets `SUPPORT_GEMINI_MODEL` only when the repo variable `SUPPORT_GEMINI_MODEL` is set (the secret must exist first, else the deploy fails). Until then prod runs the bot on OpenAI (`AI_MODELS.openai.support` on `OPENAI_API_KEY`, 2026-11-29). Steps: docs/CHATBOT.md §1.
- **Free-tier privacy.** Google's free tier may use prompts to improve its products. If the bot is moved to Gemini, visitor questions (emails/phones removed first) go to Google. `/privacy` (30 Nov 2026) names OpenAI only, matching prod; add Google (Gemini) to Privacy §4/§6 before setting `SUPPORT_GEMINI_MODEL` or `GEMINI_PHOTOS_ENABLED`.
- **Free-tier limits** (15 RPM, 500 RPD on gemini-3.5-flash-lite, per project, not guaranteed). On a Gemini failure the bot answers from the best keyword match and logs a failed `ai_calls` row; watch that count.
- **`support_questions` has no cap or pruning.** One row per distinct question; abuse is bounded only by the per-IP daily cap (`SUPPORT_DAILY_LIMIT`, in memory per instance, resets on deploy) and the strict rate limit. Add pruning if it grows.
- **FAQ facts to confirm** are listed in `docs/CHATBOT-FAQ.md` (e.g. the landing page says 3 free photo scans a day, the billing rules say none).

- **2026-11-30 fix round:** (a) Health Connect / Play policy expects an in-app way to delete synced health data; the in-app delete was removed by request, leaving account deletion + email. Play review may reject; re-add a delete row if so. (b) `confirmAction` from inside a `Sheet` (both are RN Modals) likely never shows on iOS: still used in `coach/chat-history-sheet.tsx` (delete chat) and `reminders/reminder-sheet.tsx` (delete reminder); only the delete-account flow was fixed. Unverified on device. (c) Legal text is engineering-written from the code, not lawyer-reviewed. (d) Support FAQ data changes need `pnpm db:seed` (prod: migrate job on deploy).

- 2026-12-01 — Landing Premium cards show a struck-through ~~₹199~~ before ₹189 (`apps/web/src/app/(marketing)/_components/premium.tsx`). ₹199 was only ever a planned price (decisions.md 2026-10-13), never charged; a strikethrough "was" price that was never charged can count as a misleading reference price under consumer-protection rules. ~~₹2,400~~ on Yearly is the same kind of reference (no yearly plan was ever sold at ₹2,400). User decision; revisit before launch.

## Launch audit (2026-12-03/04, uncommitted)

Fixed: in-app Privacy/Terms no longer name the payment provider or say Premium is on the website (`inAppLegalDoc`); hourly sweeps (30-day account erase, photo purge, session cleanup) now run on the API when there is no worker (`common/housekeeping.ts`; before this prod never erased deleted accounts); GET /billing waits ≤1.5 s for Razorpay (`syncIfDueWithin`); pg pool keeps idle connections 5 min + warm-up; presigned read URLs stable per hour; AI name matching never uses LABEL_SCAN foods; check-in dates must be real and not in the future; meal edits capped at 40 items; logs drop query strings; health-data requests logged; barcode double-lookup P2002; web `?next=` open redirect (`lib/safe-next.ts`); blog 5xx no longer 404s; unused fonts; admin dates in IST; app: shutter/gallery/relog double-tap guards, sign-out clears the running session + notices, billing-unreadable falls back to /me plan, water refetch after weigh-in/training, offline banner pass-through, font error no longer hangs the cover, meal photo cacheKey.

Open (verified by audit, not fixed):

- Razorpay webhook: no delivery ever reached prod after the 2026-12-02 ₹1 payment; check Dashboard → Webhooks (URL `https://api.fitr8.com/api/billing/razorpay`, active, subscription.* events, secret = Secret Manager value).
- Prod has no APPLE_CLIENT_ID / APPLE_SERVICES_ID (`/api/auth/providers` apple:false): iOS Sign in with Apple fails; website Apple login off.
- Invite share text links www.fitr8.com (website shows prices) — owner call.
- Landing still shows "Coming soon to App Store/Google Play" until Vercel APP_STORE_URL / PLAY_STORE_URL are set.
- Fixed 2026-12-04 (API): daily limits in `usage_windows` (no reset by chat delete / timezone, atomic), count caps serialized, /training/week and photo-meal perf, gzip (api.md "Launch audit fixes").
- Fixed 2026-12-04 (app, web): see mobile.md / web.md "Launch audit" sections (launch prefetch, 850 ms cover, precise refetch, water wave sleeps, 3 day pages, coach FlatList, timezone foreground sync `lib/use-timezone-sync.ts` → PATCH /api/profile/timezone; web: Zod off the landing, -32% landing JS, hero video deferred, LCP, SEO, security headers).
- Still open: DB tier db-f1-micro + pool 5 vs Cloud Run concurrency 40 (owner excluded instance size 2026-12-04); script Content-Security-Policy (needs allow-list for Razorpay, gtag, Google/Apple sign-in); HSTS includeSubDomains/preload once all hosts are HTTPS-only; a Zod-free `@fitr8/contracts/constants` export would let web drop `lib/contracts-lite.ts`.
- New behaviour to watch: free users get 402 on POST /api/workouts/logs and POST /api/training/logs (every workout Premium since 2026-12-05); POST /welcome-back is 409 unless a welcome-back is pending; HEIC uploads refused (app sends JPEG); signed-out web app pages redirect client-side (200 shell) to keep `?next`; hero no longer fades in (visual check).

## In-app Premium (2026-12-05, unverified on devices)

- Google Play purchases need a new Android store build: `com.android.vending.BILLING` was blocked in `apps/mobile/app.json` until 2026-12-05. Older Android builds can't load store plans; /pro falls back to "Check again" (no crash).
- **In-app purchases need console setup + 0.7.0 store builds (2026-12-06).** Code complete and tested against fakes and Apple's real verifier (test CA); never yet run against Apple/Google sandbox. Until `APP_STORE_IAP_ENABLED` / `GOOGLE_PLAY_ENABLED` are on, the app sells nothing (safe). After setup, run docs/STORE.md §9 test plan on devices. Play service-account permissions can take ~24 h (reads 403 → 503 "can't reach Google Play").
- Store notifications depend on the API being reachable; missed ones are repaired by GET /billing re-reads and the hourly sweep (`StoreSweepService` runs only where `runsHousekeeping`: prod API has no REDIS_URL, so the API runs it; if a worker + Redis is added, the worker must have the store env too).
- Apple OCSP online checks are on when deployed (`onlineChecks: isDeployed`): an OCSP outage makes verification "unavailable" (503, retried), never a false grant.
- iOS: Terms/Privacy on /pro use `showLegal` (push) from a `presentation: "modal"` screen; confirm the legal page shows above the modal, not under it.
- Store products (₹219 / ₹2,299, 30-day trial, entitlement `pro`, offering `default`) and Apple Small Business Program are owner setup (docs/PREMIUM.md "In-app purchase"); none exist yet.
