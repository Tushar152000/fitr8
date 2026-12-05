# FITR8 website and web redesign

Build contract for the public website (`/`), the desktop web app shell, and the onboarding redesign
that comes next. App screens and tokens live in [DESIGN.md](DESIGN.md); architecture rules in
[ARCHITECTURE.md](ARCHITECTURE.md). Approved prototype of the landing page:
[FITR8 Website artifact](https://claude.ai/artifact/MuywVVqmy7Qy7k3CCNNVRF).

| Part                              | Status                                                   | Where                                                               |
| --------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------- |
| Landing page `/`                  | Built (dark theme, 2026-11-30)                           | `apps/web/src/app/(marketing)/`                                     |
| About, Contact, Blog, Premium     | Built (dark theme)                                       | `(marketing)/about/`, `contact/`, `blog/`, `premium/`               |
| Legal pages                       | Built (dark theme)                                       | `(marketing)/privacy/`, `terms/`, `community-guidelines/`           |
| 404 / error pages                 | Built (dark theme)                                       | `app/not-found.tsx`, `error.tsx`, `global-error.tsx` (`StatusPage`) |
| Signed-in home `/home`            | Built (dark theme, 2026-12-05)                           | `apps/web/src/app/(app)/home/`                                      |
| Onboarding (`/onboarding` → plan) | Dark theme (2026-12-05); verify end-to-end before launch | `(app)/onboarding/`, `src/components/onboarding/`                   |
| Login `/login` and popup          | Light on purpose (matches the app's login)               | `apps/web/src/app/login/`, `src/components/login/`                  |
| Cookie banner                     | Dark theme (2026-12-05), every page                      | `src/components/analytics.tsx`                                      |
| Desktop app shell (lg+)           | Built, not reachable on the web (§2)                     | `apps/web/src/components/side-nav.tsx`, `(app)/(tabs)/`             |

### Current look (supersedes the light/purple notes in §1)

Since 2026-11-30 every public page uses the dark site theme: the `site-dark` class (`globals.css`)
re-points the shared tokens (ground/surface/line/ink → black and white, `fitr8`/`brand` → lime
`#d4f54a`, `on-brand` → black; status colours `protein`, `water`, `caution-text`, `caution-soft`
readable on black). Plus Jakarta Sans. Marketing pages, `/home` and onboarding set it on their
layout; `StatusPage` and the cookie banner set it themselves.

- **Frame:** `GlassNav` (fixed frosted pill; pages pad the top ~`pt-32`/`pt-36`) and `SiteFooter`.
  `/home` uses both (the account spot shows the person's name, My plan, Premium, Log out).
  Onboarding keeps its own focused shell: a dark rail (`#0b0b0b`, olive glow, `Wordmark`, lime step
  badges) on desktop, wordmark + estimate chip + progress bar on phones.
- **Cards:** `rounded-[20px] border border-white/[0.06] bg-surface`. Featured card (daily target,
  estimate, best plan): `border-fitr8/35` + the olive gradient `linear-gradient(160deg,#1e250a,#131510
55%,#0f0f0f)` with a soft lime glow.
- **Buttons:** primary = lime pill `bg-fitr8 text-on-brand` (lifts 1 px, presses in); secondary =
  `border border-white/15 text-white`. No hard purple shadow on dark pages.
- **Type:** kicker 13 px semibold, `tracking-[0.08em]`, lime, uppercase; headings medium (500),
  `tracking-[-0.03em]`.
- **Olive light:** a blurred radial `rgba(140,170,20,…)` at the top of a page.
- Use `text-on-brand` on brand fills, never literal `text-white`; literal white/black utilities are
  not themed.

## 1. Landing page

### Look

- **Font:** Plus Jakarta Sans only (variable, `marketingFontVars` in `src/lib/fitr8-fonts.ts`,
  utility `font-jakarta`). Headings semibold (600), body regular, tracking −0.025em on headings.
  Only the "FITR8" wordmark is extrabold. No serif, no second family.
- **Colours:** the `--color-fitr8*` tokens in `globals.css` (brand `#8116E0`, deep `#29004D`,
  lilac `#E0B8FF`, lilac-soft `#F3E8FF`, night `#151824`, soft `#F6F6F8`, footer `#101010`) plus the
  app's protein / carbs / fat / caution colours for nutrition data.
- **Signature:** a hard deep-purple offset shadow (`shadow-hard-sm|hard|hard-hover|hard-press|hard-lg`)
  on things you can press or try: CTAs, the scan demo, the feature stage, the story card. Buttons
  lift on hover (−2 px, bigger shadow) and press into the shadow on click (`hardButton` in
  `_components/cta.ts`). Nothing else gets a shadow.
- **Highlight pill:** a word set on a white pill on purple, or a purple pill on light sections
  (`PillWord`).
- **Width:** content column max **1300 px** with 16 / 24 / 40 px gutters (phone / sm / lg). Bands
  run full-bleed.
- **Light only.** The marketing site has no dark theme.

### Sections (in order)

| #   | Section       | Component                         | Content and interaction                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --- | ------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Header        | `site-header.tsx`, `site-nav.tsx` | Sticky one-row top bar: logo left; on the right Blog → `/blog` (current on any `/blog/…` page), About us → `/about` and Contact us → `/contact` (the current page underlined), then one "Log in / Sign up" button → `/login` (Google first; members go to their plan, new people to onboarding); purple over the hero, white with blur once scrolled. Below md the two links collapse behind a menu button into a white panel. Landing sections have no header links.                    |
| 2   | Hero          | `hero.tsx`                        | "Free" eyebrow, H1 "Nutrition, workouts & progress, together.", lede, Start for free + "See how it works", then `GetTheApp`: a "coming soon" pill until the apps are live, store badges after (`store-links.tsx`). Faint white FITR8 mark in the background.                                                                                                                                                                                                                             |
| 2a  | Scan demo     | `scan-demo.tsx`                   | Plate photo scans on load (lilac line, 1.3 s), then 6 food chips pop in (90 ms stagger) and the result card rises. Tap a chip ↔ highlights its row. ± steppers change portions; kcal counts to the new total. The dressing is the amber "Not sure, check this" item; adjusting it flips the badge to "All checked". "Scan again" replays.                                                                                                                                                |
| 3   | Track band    | `track-band.tsx`                  | Night band, "Track [Nutrition / Workout / Progress] at one place" (word rotates every 1.8 s, `RotatingWord`), chips for every way to log.                                                                                                                                                                                                                                                                                                                                                |
| 4   | Features      | `features.tsx`                    | Vertical tablist of 4 implemented features beside the matching app screen. Auto-advances every 6 s while on screen (progress bar on the active tab); hover or focus pauses; arrow keys move.                                                                                                                                                                                                                                                                                             |
| 5   | How it works  | `how-it-works.tsx`                | Three numbered steps (a real sequence): Set your goal · Log in seconds · Get your next move, each with a small app preview. Cards lift with the hard shadow on hover.                                                                                                                                                                                                                                                                                                                    |
| 6   | Your numbers  | `target-calculator.tsx`           | Goal, sex, age, height, weight, activity → daily kcal (counts up), protein / carbs / fat bars, BMR, maintenance, water, and one line with the numbers behind the target. Validation messages under the form. "Start with these numbers" → `/welcome`.                                                                                                                                                                                                                                    |
| 7   | Stats         | `stats.tsx`                       | Purple band, "…and everything in between.", 60+ exercises / 4 meal-logging methods / 7 days count up once when scrolled into view.                                                                                                                                                                                                                                                                                                                                                       |
| 7a  | From the blog | `from-the-blog.tsx`               | Kicker "From the blog", "Learn the why behind your numbers.", the 3 newest posts as blog cards, "Read the blog" hard button → `/blog`. Server-rendered from `latestPosts()` (`lib/server/blog.ts`, cached 5 min so `/` stays static); hidden when there are no posts. Not in the section dock.                                                                                                                                                                                           |
| 8   | FAQ           | `faq.tsx`                         | `#faq`. Sticky title and a "Still have questions?" card (email + Copy) beside a one-open-at-a-time accordion, animated height.                                                                                                                                                                                                                                                                                                                                                           |
| 9   | Final CTA     | `final-cta.tsx`                   | "Your next meal is a good place to start." + Start for free + compact `GetTheApp` (coming-soon pill, or badges once live).                                                                                                                                                                                                                                                                                                                                                               |
| 10  | Footer        | `site-footer.tsx`                 | Wordmark, live links (Blog → `/blog`, About us → `/about`, Contact us → `/contact`, and a Legal column: Privacy Policy → `/privacy`, Terms & Conditions → `/terms`, Community Guidelines → `/community-guidelines`), contact and © line. Contact details live in `_components/contact.ts` (`CONTACT_EMAIL` = askfitr8@gmail.com only: no company legal name or postal address is published, decision 2026-11-30). Social links remain hidden until official profile URLs are configured. |

### Calculator rules

The numbers come from `previewTarget()` in `packages/domain/src/nutrition/preview.ts` (unit-tested),
never from the page. It runs `planGoal`, the same rules as onboarding, with an assumed pace because
there's no dated goal yet: fat loss 0.75% of body weight a week, muscle gain 0.25%, recomposition a
5% deficit, all over 12 weeks. The usual caps still apply: 1% / 0.5% rate caps, deficit at most 25% of
maintenance, surplus 5–15%, calorie floor (1,500 men / 1,200 women, never below BMR), no deficit
under 18. Water = the rest-day `waterTarget`. Nothing is sent to the API.

Example (male, 29, 176 cm, 82 kg, lightly active, lose fat): BMR 1,780, maintenance 2,448,
target **1,836 kcal** (2,448 − 612, the 25% cap), P 148 g · C 197 g · F 51 g, water 3.0 L,
≈ 0.6 kg a week.

### Motion and accessibility

- Every animation is 150–420 ms ease-out and off under `prefers-reduced-motion` (scan, rotation,
  autoplay, count-ups and stagger all skip).
- The page is complete at rest: stats render their real numbers before counting, quotes and chips
  are in the HTML.
- Real buttons, tabs (`role="tablist"`), accordion regions with `aria-expanded`, `aria-live` on the
  scan result, calculator result and quote. Images have alt text; decorative marks are
  `aria-hidden`.
- No horizontal scroll at 390 px. Below 560 px chips drop their kcal and the result card sits under
  the photo.

### Legal pages

`/privacy`, `/terms` and `/community-guidelines` render one shared source,
`packages/contracts/src/legal.ts` (`LEGAL_DOCS`), through `_components/legal-doc.tsx` (In short,
contents, anchored sections, Share button). The app shows the same text natively at
`/legal/<id>` (Settings → Privacy & data → Legal, with Share) and in the in-app browser from the
sign-in sheet and paywall. Linked from the footer's Legal column. The text states only what the
code does (see docs/STORE.md §7): edit `legal.ts` and bump `updated` when data handling changes;
`legal-doc.test.ts` checks links, anchors and that no company name or address appears.

### Before launch

- **Member stories:** the Results/Community section was removed. If it comes back, publish only
  real feedback with explicit permission for each person's name, quote and any image.
- **FAQ "Is FITR8 free?"** follows the free tier in DESIGN.md (3 photo scans a day; typing and
  usuals free). Needs product sign-off, like answers 2–4.
- **Marketing claim:** the unsupported “World’s #1” superlative was removed. Keep public claims
  factual and supportable.
- **Store links:** set `APP_STORE_URL` / `PLAY_STORE_URL` on the web deployment once the apps are published; every "get the app" spot switches from "coming soon" to linked badges (`store-links.tsx`). There is no QR code: the old one was a stock placeholder that opened nothing.
- Unused Figma exports in `public/landing/` (testimonial photos, deco SVGs, hero outline mask) can be
  deleted once the old design is no longer needed for reference.

## 2. Desktop web app shell (not reachable on the web)

The web no longer shows the full app: `/today`, `/workout`, `/progress`, `/history`, `/profile`,
`/log/*` and `/coach` redirect to `/home` (§4); logging happens in the phone app. The shell below
stays in the code (`side-nav.tsx`, `(app)/(tabs)/`) in case the web app comes back. The full rules
are in DESIGN.md → "Desktop app shell".

- From `lg` (1024 px) the tab screens show `SideNav` (256 px: logo, Log a meal, Type a meal, Today ·
  Workout · Progress · History · Coach, profile card) instead of the bottom `TabBar`. Shortcuts:
  `L` log, `T` type, `1`–`5` nav, `6` profile.
- Content up to 1120 px; Today, Workout, Progress and History are two columns with a sticky right
  column; Profile flows into two columns.
- Today's calorie card has water (+250 / +500 ml, undo, "why this target") from `GET/POST/DELETE
/api/water`.
- Motion: page fade-in (`(tabs)/template.tsx`), ring draw-in, bar fill, `lift` hover on cards,
  button press.
- Full-screen flows (`/log/*`, `/coach`, `/onboarding`) stay a 480 px column (`AppColumn`).

## 3. Onboarding

Built. Prototype: [FITR8 Onboarding artifact](https://claude.ai/artifact/47PvZuio6rfYMLr1o16LFp).
One flow in the website's dark look (Plus Jakarta Sans, lime on black, see "Current look") for
every entry point. Code: `src/components/onboarding/` (shell, steps, flow, building animation),
`src/lib/onboarding/` (draft rules, live estimate, calculator handoff), pages under
`(app)/onboarding/`.

### Entry points

One way in for everyone (2026-11-19): "Log in / Sign up" in the header, every "Start for free"
(hero, calculator, final CTA) and old `/welcome` links all go to **`/login`** — "Log in or start
for free", Google first (dev email locally). After sign-in `next` (default `/home`) sends members
to their plan, and `/home` sends anyone not onboarded to `/onboarding`. The calculator's numbers
survive the Google round trip in sessionStorage and prefill onboarding. There is no signed-out
onboarding: `/welcome` and `/welcome/name` redirect to `/login`, `/welcome/done` to `/home`.

| Mode   | Starts at     | Who                                       | Steps (rail)                                                           |
| ------ | ------------- | ----------------------------------------- | ---------------------------------------------------------------------- |
| `new`  | `/onboarding` | Signed in, not onboarded                  | Your details · Your goal · About you · Your daily target · Get the app |
| `edit` | `/onboarding` | Onboarded, changing the goal from Profile | Your goal · About you · Your daily target (then /home)                 |

### Flow

1. **Your details** (new only; the app shows the same step to first-time users): first name
   and last name (required), phone number (optional; a bare 10-digit number is taken as +91, others
   need the country code; stored as E.164). Rules in `@fitr8/domain/person`; saved with
   `PATCH /api/profile/name`. Signed in, it's prefilled from the account (Google's full name split
   into first + last). Continue checks the number isn't on another account.
2. **Your goal**, **About you** (body + food and training, two folding parts): the same fields, options and validation
   messages as the mobile app (`apps/mobile/src/app/onboarding/`) via `lib/onboarding/draft.ts`.
   Waist, neck (and hip for women) appear under "Body measurements" only when the goal aims for
   **Body fat %**, and are required then; for other goals they're neither checked nor sent.
3. **Building your plan**: full-screen ring + three ticks, at least 2.6 s. Saves step 1, then
   `POST /api/onboarding`, in place.
4. **Your daily target** (`/onboarding/plan?flow=…`): Realistic goal, dark target card
   (maintenance ± deficit, macro split), now → goal line, BMI / BMR / workouts, warnings. "Too fast
   to be safe" variant with Keep the goal / Keep the date (`POST /api/goal/option`).
5. **Get the app** (`/onboarding/app`): before launch a "The app is almost here" card (plan saved, we'll
   email you when it's live); once store URLs are set, store badges, plus "Open the FITR8 app"
   (`fitlens://today`) on phones. This is the end of onboarding: there is no "continue on the web"
   button, so new users are sent to the phone app.
6. Signed in again later on the web → `/home` (§4).

### Layout

- **Desktop (lg):** 340 px dark rail (wordmark, steps with ticks, reached form steps clickable, live
  estimate card on the olive gradient, "Log in" link) + one question column (640 px; 860 px on the
  plan and app screens). **Wide (xl, 1280 px+):** form steps go landscape: kicker, title and a
  one-line description on the left (stays in view), the fields on the right, the footer under the
  fields (max 1160 px). The footer button sits under the content and sticks to the bottom only when
  a step is taller than the screen.
- **Phones:** logo + estimate chip (tap for the breakdown), 5-segment progress bar and "Step n of
  5", one column, Continue pinned to the bottom.

### Live estimate

The card shows the calorie number only ("Full breakdown on your plan"); macros and the goal line
wait for the plan screen. `estimateFromDraft()` (unit-tested) runs `planGoal` from `@fitr8/domain`
on the answers so far:
the landing-page preview pace until the goal step is complete, then the real goal. Display only;
the API computes the saved plan. Until there's a date of birth it uses the calculator's age.

### Calculator handoff

"Start with these numbers" on the landing page stores goal, sex, age, height, weight and activity in
sessionStorage. The flow prefills those fields, marks them "From the home page" until changed, says
"On the home page you said you're 29" under date of birth, and offers "start blank".

### Not in this change

- The mobile app's onboarding (`apps/mobile`) keeps its current look; the questions and rules
  already match.
- Login (2026-12-02): the nav has "Log in" (a popup) or, signed in, the person's name with My plan,
  Premium and Log out. The popup and `/login` show the app's three login slides (same photos,
  screenshots and headlines) beside the sign-in choices on desktop, above them on a phone
  (`components/login/`).

## 4. Signed-in web home (`/home`)

What a returning user sees after signing in on the web: basic information, read-only, in the
website's dark look (glass nav and footer, no sidebar, no logging). `/login` (members), `/welcome/done` and the PWA start URL all land here.

- **Header:** the site's `GlassNav` (logo → `/`; account spot with the name and initial, My plan,
  Premium, Log out) and `SiteFooter` at the bottom.
- **Hi, {name}** with today's date and one line: log in the app, your numbers show up here.
- **Today so far:** kcal left and meals logged; calories, protein and water bars vs target
  (`GET /api/dashboard`, `GET /api/water`).
- **Your daily target:** dark card with kcal, protein / carbs / fat, goal, weight now → goal with
  the date, training days and minutes (`GET /api/plan`).
- **Log in the app:** `GetAppCard` ("The app is almost here" before launch; store badges and the "Open the FITR8 app" deep link after).
- **Account:** name and email, Edit my plan (→ `/onboarding`, back to `/home` after saving),
  Export my data (CSV), Sign out, Delete account.

### About and Contact pages

Both use the site header and footer.

- **`/about`** (`about/page.tsx`): "About us" kicker, H1 "Eat smarter, train better, see progress.", one paragraph on what FITR8 is, three white cards (Log meals your way · Train with a plan · See your progress), then a lilac strip with the company name, address, not-medical-advice line and a Contact us button → `/contact`.
- **`/contact`** (`contact/page.tsx`, `contact-section.tsx`, `contact.ts`): left, "Questions? Write to us.", the email with Copy, company name and address; right, a name, email and message form (checked with the API's `ContactMessageSchema`, message ≤2000) with a hidden honeypot field. Send posts to `POST /api/contact`, which emails `CONTACT_TO` (askfitr8@gmail.com) over SMTP with Reply-To set to the visitor; the form then turns into a thank-you card. Errors (rate limit, SMTP off or down) show above the button. Needs SMTP configured on the API (`docs/RELEASE.md`).

## 5. Help chat ("Ask FITR8")

A round launcher (bottom right, label above it) on every public page opens the help chat: answers about
FITR8 from the FAQ, follow-up chips, and "Talk to the team", which opens `/contact?message=…` with the
visitor's question filled in. Built in `app/(marketing)/_components/support-chat.tsx`; how it works, how
to add the Gemini key and how to edit answers: `docs/CHATBOT.md`.
