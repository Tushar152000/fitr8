# FITR8 privacy and legal launch checklist

The legal source is `packages/contracts/src/legal.ts` (website `/privacy`, `/terms`, `/community-guidelines` and the app's Settings → Privacy & data render it; never copy the text elsewhere). It was checked against the code on 30 November 2026 using the team's page-by-page handoff ("FITR8 – Page & section-wise legal / privacy update plan"). This checklist records what the code now guarantees and what only an owner can confirm. It is an engineering checklist, not legal sign-off.

For each open item, record **owner**, **evidence** (test, screenshot, console link), **date** and any **blocker** on the line itself.

## Done in code (30 November 2026)

- [x] **AI provider named from production config.** GitHub repo variables: `AI_PROVIDER=openai`, `GEMINI_PHOTOS_ENABLED` and `SUPPORT_GEMINI_MODEL` unset, so meals, labels, reminders, the coach and the website help chat all run on OpenAI. Privacy §4 and §6 name OpenAI only. Turning Gemini on or switching to Anthropic needs a policy update first (`docs/RELEASE.md`).
- [x] **Health data is read-only and listed exactly.** Health Connect permissions in `apps/mobile/app.json` are all `READ_*`; HealthKit read types are in `apps/mobile/src/lib/health/healthkit.ts`. Privacy §2 lists both.
- [x] **Export labelled truthfully.** `GET /api/export` = confirmed meal items, weigh-ins and body measurements. The app row says so; Privacy §8 says what is not included and how to ask for it.
- [ ] **Export is Premium only (2026-12-01, product decision).** Free users get 402 `data_export`; Privacy §8 promises everyone a free copy by email (Privacy request). Have counsel confirm this meets DPDP/GDPR access rights, and make sure support answers those emails.
- [x] **Account deletion is durable for photos.** The deletion transaction writes a `photo_purges` row; `PhotoPurgeService` removes the user's `meals/` and `avatars/` prefixes and deletes the row only when storage confirms. Failures are retried hourly on worker processes, and from the third attempt each failure is logged at `error`. S3 per-object failures (`DeleteObjects` `Errors`) now count as failures. e2e: `apps/api/test/auth.e2e.spec.ts` (storage down, retry fails, retry succeeds, repeat delete).
- [x] **Label scans unlinked on deletion.** `foods.submittedById` is cleared in the deletion transaction, matching Privacy §6/§7.
- [x] **Deletion screen explains the scope.** The delete sheet lists what goes and what stays (unlinked label data, backups) before the person confirms.
- [x] **Minimum age enforced on the server.** `OnboardingSchema` rejects birth dates under 13 or over 100 (the apps already did). e2e: `apps/api/test/plan.e2e.spec.ts`.
- [x] **Privacy request route.** App: Settings → Privacy & data → Privacy request (email, subject "Privacy request"). Website: `/contact` has a "Privacy requests and complaints" block linking `/privacy#your-rights`.
- [x] **Health access instructions.** Settings → Privacy & data shows where to stop sharing on iPhone and Android.
- [x] **Legal entity and address:** decided 2026-11-30 not to publish a company legal name or postal address anywhere. Pages name "FITR8" and the contact email only. Revisit if a store or regulator requires a registered address.

## Confirm before public launch (owner only)

- [ ] **Privacy contact:** `askfitr8@gmail.com` is monitored and access-controlled; a named internal owner handles access, correction, deletion, consent-withdrawal and complaint requests within the promised 30 days, and can delete only synced health data on request (Privacy §5). Send a test "Privacy request" from the app and the website and record the reply.
- [ ] **Alerting on stuck photo purges:** create a Cloud Logging alert on `PhotoPurgeService` `error` lines in `fitlens-prod`, and check `SELECT count(*) FROM photo_purges` is 0 after a test deletion in production.
- [ ] **OpenAI terms:** record the current API data-retention, training-use and region terms for the production OpenAI organisation (and zero-retention status, if any). The policy deliberately makes no "never trains" claim until this is confirmed.
- [ ] **Infrastructure and regions:** confirm production providers and regions for API, database, object storage (Cloudflare R2), website (Vercel), logs, backups and app updates (Expo). Remove or add providers in Privacy §6 to match.
- [ ] **Backups and retention:** document database, object-storage, logs and support-email retention, including backup rotation. The policy says only "a short time"; replace with a period once confirmed. The repo confirms 90-day auth-event retention only.
- [ ] **Export completeness:** decide whether to expand `GET /api/export` to profile, workouts, water, coach chats and health data (Premium "formatted export" is planned in `docs/PREMIUM.md`). Until then, privacy requests for those are handled by email.
- [ ] **Premium disclosures:** confirm live store prices and trial (planned ₹189/month, ₹1,999/year, 7-day trial) match the paywall, and that Terms §6 wording matches the live purchase flow. Razorpay/UPI is not mentioned anywhere and must not be until it is live and tested.
- [ ] **Minors:** have counsel review the 13–17 "with a parent or guardian" wording. There is no guardian-consent step in the app; DPDP verifiable parental consent for under-18s may require one.
- [ ] **Health Connect / Play review:** Play may require an in-app way to delete synced health data (removed by request, see `.claude/context/risks.md`). Re-add if review asks.
- [ ] **Analytics QA:** on a clean browser, check Allow and No thanks on the cookie banner; after No thanks no requests go to Google Analytics. Confirm the production GA measurement ID and Firebase events match `docs/ANALYTICS.md`.
- [ ] **Health revoke QA (device):** revoke FITR8 in Apple Health / Health Connect and confirm sync stops.
- [ ] **Legal review:** Indian counsel reviews the Privacy Policy, Terms, Community Guidelines, subscription wording and DPDP Act/Rules obligations before launch.

## Required QA before sign-off

- [ ] New user can open the Privacy Policy and Terms before or at sign-in.
- [ ] Analytics Allow and Reject behave correctly on a clean browser session.
- [ ] Export downloads a CSV whose contents match its label.
- [ ] Account deletion removes database rows and stored photos; a forced storage failure leaves a `photo_purges` row that the hourly sweep clears.
- [ ] AI Coach and meal-photo requests go only to OpenAI and carry no email or phone number.
- [ ] Health permissions can be revoked and syncing stops.
- [ ] Premium price, trial, renewal and cancellation wording matches the live purchase flow.
- [ ] A test privacy request reaches the owner and gets a reply.

## Source-backed notes

- Sign-in uses Google and Apple; accounts are database-backed.
- Meal, label and profile photos are stored through the S3-compatible storage adapter (Cloudflare R2 in production).
- Barcode lookups use Open Food Facts. In-app subscriptions are checked directly with Apple and Google (no third party); website payments run through Razorpay.
- Google Analytics: web GA4 loads only after cookie-banner consent and only when `GA_MEASUREMENT_ID` in `apps/web/src/lib/ga-id.ts` is set; the app uses Firebase Analytics without the advertising ID. Events never carry health values (`packages/contracts/src/analytics.ts`). No advertising SDKs.
- Auth-event cleanup keeps sign-in events for 90 days. This is not a general retention or backup schedule.

## India data-protection reference

Review the notified [Digital Personal Data Protection Rules, 2025](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf) and the [MeitY DPDP Rules page](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa?pageTitle=Digital-Personal-Data-Protection-Rules-2025). The Rules have phased commencement dates; counsel should map them to FITR8's launch and processing.
