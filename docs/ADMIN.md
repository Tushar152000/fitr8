# FITR8 admin

One staff admin at `/admin` for every internal tool. The blog is the first section; more
(users, foods, reports…) plug into the same sign-in, roles, guard and menu.

```
/admin/login        Google sign-in (dev email sign-in locally)
/admin              Home: one card per section + the team
/admin/team         Staff and roles (everyone sees it; admins change it)
/admin/no-access    Signed in, but not staff
/admin/blog/*       Blog section (docs/BLOG.md)
/admin/feedback     Feedback section: users' in-app feedback (admins only)
/admin/support      Chat questions: what the website help bot couldn't answer (admins and editors)
```

## Staff and roles

Staff sign in with their normal Google account; that creates an ordinary FITR8 user. Access is a
`staff_members` row owned by the `admin` module (`apps/api/src/modules/admin`).

| Role   | Everywhere                | Blog section                                                      |
| ------ | ------------------------- | ----------------------------------------------------------------- |
| ADMIN  | Everything, plus the team | Everything                                                        |
| EDITOR | Runs content              | Publishes, edits every post, categories, tags, redirects, authors |
| AUTHOR | Contributes               | Writes own drafts; an editor publishes                            |

- Rules are pure functions: `@fitr8/domain/staff` (`staffCan`: the team) and each section's own map
  (`@fitr8/domain/blog` `blogCan`). The API enforces them; the web only hides what you can't do.
- **First admins:** `ADMIN_EMAILS` (Google emails, comma separated). In production set it as a GitHub repo
  variable (Settings → Secrets and variables → Actions → Variables; a secret of the same name also works); the next deploy passes it to the API. They become (and stay)
  ADMIN on first visit; the UI can't demote or remove them ("Set in ADMIN_EMAILS").
- **Inviting:** `/admin/team` → email + role. The row shows "Invited" until that account first opens
  `/admin`, then links to it. The last other admin can't be removed or demoted.
- Removing someone keeps their work (blog posts stay, without an author).

## API

- `GET /api/admin/me` → `AdminMeDto`: the staff member, `can.manageTeam`, and one permission block
  per section (`sections.blog`, `sections.feedback`, `sections.users`). The web builds its menu from it.
- `GET/POST /api/admin/staff`, `PATCH/DELETE /api/admin/staff/:id`.
- Every `/api/admin/**` controller uses `@UseGuards(StaffGuard)` (after the global AuthGuard) and gets
  the caller with `@Staff() actor: StaffActor`. Not staff → 403 with the "no access" message.

## Adding a section

1. **Rules:** `packages/domain/src/<section>.ts` — a `<section>Can(role, action)` over `StaffRole`.
2. **API:** a module that imports `AdminModule`; its controller is `@Controller("admin/<section>")`
   with `@UseGuards(StaffGuard)` and `NoStoreInterceptor`. It owns its own tables; staff come from
   `StaffService`.
3. **Permissions:** add `sections.<section>` to `AdminMeDto` (`packages/contracts/src/admin.ts`) and
   fill it in `StaffService.me`.
4. **Web:** pages under `apps/web/src/app/admin/(panel)/<section>/` (they get the shell and
   `requireStaff()`), a group in `SECTIONS` (`components/admin/admin-nav.tsx`) and a card on the
   home page (`app/admin/(panel)/page.tsx`). Browser calls: `adminApi("/<section>/...")`.
5. **Tests:** `apps/api/test/<section>.e2e.spec.ts` (401, 403 for non-staff, role checks, happy path).

## Feedback section

Help & support → "Send feedback" in the app posts `POST /api/feedback` (signed in; strict per-minute
limit plus 5 messages per account per hour → 429). Rows live in `feedback` (owned by
`modules/feedback`; deleted with the account). `GET /api/admin/feedback?page=` lists them newest
first, 50 a page, with the sender's id, name and email so the team can reply. Only ADMIN may read
them (`@fitr8/domain/feedback` `feedbackCan`; others get 403 and the menu group is hidden). Web:
`app/admin/(panel)/feedback/page.tsx`, menu group "Support", card on the admin home. e2e
`test/feedback.e2e.spec.ts`.

## Users section

`GET /api/admin/users` (ADMIN only, `@fitr8/domain/users-admin` `usersAdminCan`; others get 403 and
the menu group is hidden) returns `AdminUsersOverviewDto`: totals (accounts, onboarded, Premium now),
**active users** = distinct people with a session seen in the last 24 h / 7 days / 30 days (plus app
vs web for the week), signups for the same windows and per UTC day for the last 14 days, and the 25
most recently active people (name, email, last seen, app/web, plan, joined). A session's last seen
time is refreshed at most once a day, so "today" can lag by up to a day. Code: `modules/users/
users-admin.{controller,service}.ts`; web `app/admin/(panel)/users/page.tsx`, menu group "Users",
card on the admin home; e2e `test/admin-users.e2e.spec.ts`.

**Restoring a deleted account (2026-12-01).** Deleting an account closes it at once and erases it
30 days later (`AccountPurgeService`, hourly). When the person emails askfitr8@gmail.com within the
30 days, check the request comes from the account's email, open them under Users (the page shows a
"Deletion requested" banner with the erase date) and press **Restore account**
(`POST /api/admin/users/:id/restore`, ADMIN only; 409 if not pending, 404 once erased). They can sign
in again straight away.

`GET /api/admin/users/:id` (ADMIN only, unknown id → 404) → `AdminUserDetailDto`: one person's
**basics** for `/admin/users/[id]` (each row of the recently active list links there): account
(name, email, phone, joined, onboarded, timezone), plan (Premium or Free, store, renews/ends), the
active goal's kind and dates, usage counts (meals total and last 7 days, last meal, water logs,
workouts, coach messages typed) and up to 10 signed-in devices. By design **no health values**
(weight, measurements, birth date, sex, health-app data) and no meal contents; the e2e checks it.

## Chat questions section (support bot)

The website help bot ("Ask FITR8", docs/CHATBOT.md) saves every question it can't answer, so the team
can turn them into FAQ answers. `support_questions` (owned by `modules/support`): one row per distinct
question (`key` = lower-cased text without punctuation), `count` of asks, `status` OPEN / ANSWERED /
IGNORED. **Visitor text is sanitised first** (emails, web addresses and phone-number-like digit runs
removed, cut to 300 characters) and no visitor identity, IP or session is stored. Greetings, off-topic
questions and questions the FAQ answers are not collected.

- `GET /api/admin/support/questions?status=&page=` lists one status, most asked first, 50 a page, with
  `open` (the count to answer). `PATCH /api/admin/support/questions/:id {status}` marks one answered,
  ignored, or open again. A question marked ANSWERED that visitors ask again goes back to OPEN.
- Rules: `@fitr8/domain/support` `supportCan`: ADMIN and EDITOR read and manage; AUTHOR can't (403).
  `sections.support {read, manage}` in `AdminMeDto`.
- Web: `app/admin/(panel)/support/page.tsx` (tabs To answer / Answered / Ignored), menu "Support → Chat
  questions", card on the admin home. "Copy as FAQ stubs" copies the open questions as `## Question`
  headings to paste into a file in `packages/db/prisma/data/support/` (then `pnpm db:seed`).
- e2e `test/support-questions.e2e.spec.ts`.

## Code

- API: `modules/admin/` (`staff.service.ts`, `staff.guard.ts`, `admin.controller.ts`); e2e
  `test/admin.e2e.spec.ts`.
- Web: `app/admin/` (login, no-access, `(panel)/layout.tsx`), `components/admin/` (shell, nav,
  team, shared UI), `lib/admin/` (`adminApi`/`blogApi`, `requireStaff`).
