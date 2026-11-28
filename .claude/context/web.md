# apps/web — Next.js 16 (pure API client)

Paths relative to `apps/web/src/`. `next` 16.3.6, React 19.2. Read `node_modules/next/dist/docs/` before Next-specific code (AGENTS.md).

## What the web is today

Landing + legal + onboarding + read-only `/home`. Logging, coach, tabs live in the phone app.

- `app/(app)/(tabs)/layout.tsx`: `await requireOnboardedViewer(); redirect("/home")` — today/workout/progress/history/profile unreachable, children never rendered.
- `app/(app)/log/layout.tsx`, `app/(app)/coach/layout.tsx`: unconditional `redirect("/home")`.
- That screen code (~6k lines) still compiles and is maintained; `components/side-nav.tsx`, `components/app-column.tsx` are not wired anywhere. Reviving desktop = rewriting layouts, not just removing redirects.

## Next 16 conventions used

- **No backend in Next** (2026-11-11): no `proxy.ts`, no route handlers, no rewrites. Browser calls the API directly via `apiUrl()` (`lib/api-url.ts`, `NEXT_PUBLIC_API_URL`, inlined at build; default `http://localhost:4000`) with `credentials: "include"`. Server rendering uses `apiBaseUrl()` (`lib/api-base.ts`: `API_INTERNAL_URL` → `NEXT_PUBLIC_API_URL` → localhost:4000) and forwards the cookie.
- `PageProps<"/route">` global types (needs `next typegen`; typecheck = `next typegen && tsc --noEmit`). `params`/`searchParams` are Promises, always awaited.
- `vercel.json`: `git.deploymentEnabled.main = false` — production web deploys come only from the Deploy workflow (after the API); PR previews still deploy.
- `next.config.ts`: outside production, loads the repo-root `.env` (`process.loadEnvFile`, shell wins) and sets `NEXT_PUBLIC_API_URL ||= API_PUBLIC_URL` (one env file locally); `output: "standalone"`, `allowedDevOrigins`, unused `serverActions.allowedOrigins`.
- No `"use cache"`/revalidate; server fetches use `cache: "no-store"`; per-request dedupe via React `cache()`.
- No `loading.tsx` / `error.tsx` / `not-found.tsx` / `global-error.tsx`. No service worker. Manifest `app/manifest.ts` (`start_url: "/home"`, theme `#8116E0`; root viewport themeColor `#f6f6f8`).

## Routes

- `/` `(marketing)/page.tsx` server; no auth check. `TargetCalculator` (client) uses `previewTarget` from `@fitr8/domain/nutrition`, stashes to sessionStorage → `/login`. `Hero`/`GetTheApp` read `storeLinks()` (`components/store-links.tsx`: `APP_STORE_URL`/`PLAY_STORE_URL`) — page may be statically prerendered, so runtime env might not apply (unverified).
- `/privacy`, `/terms` static `LegalPage`.
- Landing order (`(marketing)/page.tsx`): Hero, TrackBand, Features, HowItWorks, TargetCalculator, Stats, FromTheBlog, Faq (`#faq`), FinalCta. Results/testimonials section removed. Separate pages: `/about` (`about/page.tsx`, static) and `/contact` (`contact/page.tsx` → `ContactSection`).
- Contact: `_components/contact.ts` holds `CONTACT_EMAIL` (askfitr8@gmail.com), `COMPANY_NAME`, `CONTACT_ADDRESS` and `validateContact` (runs `ContactMessageSchema` from contracts, first message per field; tested in `contact.test.ts`). `ContactSection` (`contact-section.tsx`, h1, only on `/contact`) = email + address beside a name/email/message form with a hidden honeypot `website` input; Send → `api("/api/contact", POST)` (browser client), shows "Sending…", then a thank-you card ("Send another message"); API errors shown above the button. `CopyEmail` (`copy-email.tsx`) = mailto + Copy button, used by the contact section and the FAQ's AskCard. `faq.tsx` `Faq` = original layout: sticky title + AskCard beside the accordion (one open at a time), "What is FITR8?" first.
- Header nav (`_components/site-nav.tsx`, rendered in `site-header.tsx`): `NAV_LINKS` (`:10`) = Blog → `/blog`, About us → `/about`, Contact us → `/contact`; `NavAnchor` marks the link matching `usePathname()` or a sub-path of it (`aria-current="page"`, underlined). `DesktopNav` (md+) plain text; `MobileNav` (below md) menu button + white panel with the links and Log in (header Log in hidden below sm). No section links, no scroll-spy, no bottom nav. Header right side: DesktopNav (md+) + one "Log in / Sign up" button → `/login` + MobileNav (below md; the menu has only the two links).
- Landing also has "From the blog" (`(marketing)/_components/from-the-blog.tsx`, 3 newest posts via `latestPosts()` with `revalidate: 300`, hidden when empty) and Blog links: first entry of `NAV_LINKS` in `site-nav.tsx` (current on `/blog/…` too) and in `site-footer.tsx`.
- One entry (2026-11-19): header "Log in / Sign up", every "Start for free" and the calculator go to `/login`. `/welcome`, `/welcome/name` → redirect `/login`; `/welcome/done` → `/home`. No signed-out onboarding (no `welcome` mode, `FinishSignup`, pending stash; `pending.ts` keeps only the calculator handoff).
- `/login` ("Log in or start for free", members → plan, new → onboarding via `/home`): `next` must match `/^\/(?![/\\])/`, default `/home`; Google `<a href="/api/auth/google?returnTo=…">`; dev login if `providers.dev`. **No Apple button.** Shows `?error=` (≤200 chars).
- `(app)/layout.tsx`: `requireViewer()` (401 → /login, no `?next`), `OfflineBanner`.
- `/home`: `requireOnboardedViewer`; parallel `serverApiOrNull` `/plan`, `/dashboard`, `/water`; TodayCard, PlanSummary, GetAppCard; Export `<a href="/api/export">`; SignOut + DangerZone imported from `(tabs)/profile/profile-controls.tsx`.
- `/onboarding` (new|edit by `onboardedAt`), `/onboarding/plan` (plan or `TooFastPlan` → `POST /api/goal/option`), `/onboarding/app`.
- `/dev/ui` 404 in production.

## Blog (docs/BLOG.md)

- Public `app/(marketing)/blog/`: index (`?page`), `[slug]` (generateMetadata: title/description/canonical/OG article/robots noindex; JSON-LD BlogPosting + BreadcrumbList + FAQPage; 308 via `permanentRedirect` on `details.redirectTo`), `category|tag|author/[slug]`. Data `lib/server/blog.ts` `blogGet` — `cache: "no-store"`, returns `{ok:false,status:0}` when the API is unreachable (build). Article body `components/blog/article.tsx` + `.blog-prose` (globals.css). `app/sitemap.ts` (force-dynamic) + `app/robots.ts` (disallow /admin and app routes). `lib/site-url.ts` `NEXT_PUBLIC_SITE_URL` (dev: `PUBLIC_URL` via next.config).
- Admin (universal, docs/ADMIN.md) `app/admin/`: `login` (Google `returnTo=/admin`, dev login), `no-access`, `(panel)/` layout `requireStaff()` (`lib/admin/server.ts:35`: signed out → /admin/login, not staff → /admin/no-access). `(panel)/page.tsx` home (section cards), `team` (staff, `components/admin/team-manager.tsx`), `blog/` section: dashboard, posts, `posts/[id]` editor, `posts/[id]/preview`, categories, tags, media, redirects, profile; `feedback/` (admins only: users' in-app feedback, paged; card on home when `sections.feedback.read`). Menu `components/admin/admin-nav.tsx` `SECTIONS` (`:42`; a group's optional `show` hides it, Feedback group "Support"). Browser `adminApi` / `blogApi`, server `adminServerApi` / `blogServerApi` (`lib/admin/`). `serverApi`/`api` take `signInPath`.
- Editor `components/admin/editor/post-editor.tsx`: opens `contentJson`, or `contentHtml` when the doc is empty (`hasBlocks`, posts created via the API); autosave 2 s, Ctrl/⌘S snapshot, 409 → stops autosaving; Tiptap 3.33 (`rich-editor.tsx`: StarterKit, Image, TableKit, Youtube nocookie, Placeholder); SEO panel uses domain `seoChecks` + `lib/admin/analyse.ts` (tested). Uploads `lib/admin/api.ts` `uploadBlogImage` (presigned PUT). Import post (Posts page, manageContent): `components/admin/import-post.tsx` + pure `lib/admin/import.ts` (`parseManifest`, `localImages`, `rewriteImageSources`, `missingFiles`; tested) turns `content/blog/<slug>/` (post.json + article.html + images) into a draft via the existing admin API.

## Help chat "Ask FITR8" (docs/CHATBOT.md)

- `app/(marketing)/layout.tsx` mounts `_components/support-chat.tsx` on every public page: a round launcher with a label above it, a chat panel, follow-up chips, links in answers, "Talk to the team" → `/contact?message=…` (the contact page is async and passes `initialMessage` to `ContactSection`). Pure helpers + tests: `support-chat-lib.ts` (history, `linkify`, `contactHref`, `loadChat`/`saveChat` in `sessionStorage`). Calls `POST /api/support/chat` via `lib/client/api.ts`.
- Admin: `app/admin/(panel)/support/page.tsx` (tabs To answer / Answered / Ignored) + `components/admin/support-questions.tsx` (mark answered / ignore / reopen, "Copy as FAQ stubs", `lib/admin/support-stubs.ts`); menu "Support → Chat questions" and an admin-home card, gated by `me.sections.support`.

## Auth

Web never touches tokens: the API sets an httpOnly cookie (prod `__Secure-fitlens_session`, Domain `.fitr8.com`; local host-only `fitlens_session` on localhost, shared across ports). Google/export links are `apiUrl(...)` hrefs. `lib/server/api.ts`: `serverApi()` forwards cookie, x-forwarded-for, x-request-id; 401 → `redirect("/login")`; errors → `ApiError(status, body.error, body.details)`; `serverApiOrNull` swallows ApiError; `currentUser()`; `requireViewer` (cached, tz default `Asia/Kolkata`); `requireOnboardedViewer`. Browser `lib/client/api.ts`: 401 → `location.assign("/login")`. Providers `lib/server/providers.ts` (fallback `{google:true, apple:false, dev:false}`). Sign out `POST /api/auth/signout`; delete account = `window.prompt("DELETE")` → `DELETE /api/account`.

## Onboarding

- `lib/onboarding/draft.ts` `weightDirectionProblem` (mirrored in mobile `onboarding-draft.ts`): step 2 blocks a weight target within 0.5 kg of current weight or the wrong way for the goal, pointing to Recomposition. Plan page `paceLine` shows words instead of "0 kg a week" ("At your target weight" badge).

- Steps (`components/onboarding/onboarding-flow.tsx:37`): new = name, goal, about; edit = goal, about (`OnboardingMode` = new | edit; `parseMode` maps old `?flow=welcome` to new). "about" = body + food/training merged (validates draft steps 2+3). Step 1 "Your details" (`steps.tsx` `NameStep`, `PhoneField`): first + last name required, phone optional with a flag/dial-code `<select>` (domain `PHONE_COUNTRIES`, default IN); rules `@fitr8/domain/person`. Signed in, Continue on step 1 calls GET `/api/profile/phone-check` and shows `PHONE_TAKEN`; "new" saves step 1 via PATCH `/api/profile/name` before POST onboarding (409 → back to step 1). Prefill `app/(app)/onboarding/page.tsx`: `splitName`, dev-login names (= email local part) skipped, `splitPhone`. Plan steps carry a one-line lead (`STEP_LEADS`).
- Continue/Build looks disabled (`aria-disabled`, `NOT_READY`) until the step is valid but stays clickable: a click runs the checks and highlights the field. The hint names the first problem (`problems` → `hintFor` + `FIELD_LABELS`, e.g. "Your target (68 kg) is above this weight…"), so a filled-in but rejected field never looks stuck. Same for "Next: Food and training".
- "About you" = two `FoldSection`s (`components/onboarding/fold-section.tsx`): Your body / Food and training, icon badge → tick/warning, one-line summary when folded (`lib/onboarding/summary.ts`, tested), height animated with grid rows 0fr↔1fr, folded panel `inert`; panel is a 2-column grid from md (`FULL` = `md:col-span-2` in `steps.tsx`). Errors reopen the part that holds them. Rail lists the parts as sub-steps (`ShellSubstep`, `shell.tsx:11`; dot / filled dot / tick) and the phone header names the current one.
- Layout: `OnboardingShell` `split` (all form steps, `:351`): at xl a 2-column grid (heading left, sticky; `StepBody` right, `:563`; footer in column 2). Each form step renders exactly two children. `EstimateCard` shows kcal only.
- Measurements: waist/neck/hip shown, validated and sent only when `wantsBodyFat` (`draft.ts`); `estimate.ts` ignores them otherwise. Medical checkbox reveals an optional "Tell us about it" note (≤500, `MEDICAL_NOTE_MAX`), sent only while ticked.
- Draft `lib/onboarding/draft.ts` (strings; `validateStep`; `toPayload()` → `OnboardingInput`; experience defaults BEGINNER, 3 days, 45 min; browser tz). Live estimate `lib/onboarding/estimate.ts` (domain `planGoal`, `bodyFatNavy`).
- sessionStorage `lib/onboarding/pending.ts`: `fitr8.onboarding.calculator` only (read via `useSyncExternalStore`).

## Pro

Web ignores Pro: never reads `MeDto.plan`, `UsageDto.plan/paywall`, `/api/billing`. Hardcoded "Free plan"/"Go Pro" and `[PRICE]` in `components/ai-limit-sheet.tsx` (only on dead screens). `/home` shows no plan.

## Env

`NEXT_PUBLIC_API_URL` (browser + SSR fallback; build time), `API_INTERNAL_URL` (optional SSR override), `APP_STORE_URL`, `PLAY_STORE_URL`. GA Measurement ID is a constant, not env: `lib/ga-id.ts` `GA_MEASUREMENT_ID` (empty = no GA, no banner).

## Analytics (docs/ANALYTICS.md)

`lib/client/analytics.ts`: `GA_ID` (from `lib/ga-id.ts`), consent in localStorage `fitr8.analytics-consent` (`useConsent` via useSyncExternalStore; blocked storage = no choice), `setConsent("denied")` sets `ga-disable-<id>` + deletes `_ga*` cookies, `track()` only when GA_ID and granted (`sendGAEvent`). `components/analytics.tsx`: `<Analytics/>` in root layout renders banner until a choice, `<GoogleAnalytics>` (@next/third-parties 16.3.6) only when granted; `AnalyticsChoice` on `/privacy`. Events: calculator_used (calculator CTA), store_click (`components/store-badge-link.tsx`), onboarding_complete (onboarding-flow non-edit, finish-signup). No web `login` event (Google sign-in is a server redirect).

## Tests

Vitest node env, `src/**/*.test.ts`: `lib/onboarding/{draft,estimate,pending}.test.ts`, `app/(app)/coach/stream.test.ts`, `app/(app)/log/[id]/rows.test.ts`, `lib/client/analytics.test.ts` (consent gating). No component/E2E tests; untested: serverApi, offline queue, finish-signup, login `next` sanitiser.

## Duplication

`lib/onboarding/draft.ts` and `app/(app)/log/[id]/rows.ts` are copied in mobile. Label maps (goal/diet/activity) repeated across files; numeric ranges duplicated instead of from contracts.

- Fonts: `next/font/local` from `apps/web/src/fonts/*.woff2` (Fontsource 5.3.0, OFL, `LICENSES.txt`): Bricolage + Figtree in `app/layout.tsx`; Jakarta, Inter, Playfair italic, Roboto 700 in `lib/fitr8-fonts.ts`. No build-time Google download (it failed CI intermittently).

- 2026-11-24: `/privacy` adds "Apple Health and Health Connect" (what is read, stored, never sold/ads/analytics, disconnect + delete) and a §7 delete bullet; updated date 24 Nov 2026.
- 2026-11-28 landing refresh: FAQ "Is FITR8 free?" now matches the app (photo/barcode scans, coach and the full plan are Premium; the old "3 photo scans per day" was wrong) + new FAQs "What can the AI coach do?" and "Does FITR8 work with Apple Health?"; hero badge "Type meals, water & streaks · Premium adds photo scans"; `features.tsx` tabs: Snap, Scan, AI coach (`feature-mocks.tsx` `CoachMock`), weekly plan ("Your week, planned for you", lift image), Apple Health (`HealthMock`), Progress — a Feature has `src` (image) or `art` (HTML mock); `plans.tsx` `Plans` (Free vs Premium, list prices ₹125/mo billed yearly ₹1,499 or ₹149 monthly) between FromTheBlog and Faq. `/login` Terms line is 10 px (user change).
- Admin `/admin/users` (`app/admin/(panel)/users/page.tsx`): active users today/week/month (app vs web), signups + 14-day bar chart, totals in the lead, recently active table; menu group "Users" → "Active users" (`admin-nav.tsx`, `show: sections.users.read`); "Active users" card on the admin home. Each recently active row links to `/admin/users/[id]` (`app/admin/(panel)/users/[id]/page.tsx`: Account, Plan & goal, Usage, Signed-in devices; 404 → notFound()).
