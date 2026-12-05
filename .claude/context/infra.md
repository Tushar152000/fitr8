# Infra, CI, deploy, local

## CI/CD `.github/workflows/ci-cd.yml` (the only workflow, 2026-11-27; replaced ci.yml, deploy.yml, mobile-release.yml)

Triggers: every PR, push to main, manual (`workflow_dispatch` inputs: `deploy` (default on, main only), `deploy_all`, `store_build` none/all/ios/android, `store_profile` production/preview, `submit`). Concurrency `ci-cd-<ref>`: PR runs cancel older ones; main runs queue (deploys never overlap).

- Checks: job `check` (Postgres 17): frozen install → `format:check` → `prisma validate` → **`pnpm db:drift`** (migrations vs schema, shadow DB `fitlens_shadow`; exit 2 = drift) → `turbo run lint typecheck test build` → `pnpm test:scripts`. Job `workflows`: actionlint 1.7.7 (also shellchecks `run:` blocks) + shellcheck on `infra/**/*.sh`. Job `docker` (PRs only): api + web images (web with `NEXT_PUBLIC_API_URL`). `pnpm check` locally skips format, drift, build, docker, workflow lint. `apps/web/turbo.json` and `packages/db/turbo.json` make `typecheck` depend on the package's own `build` (they share `.next` / `src/generated`; in parallel they raced).
- Deploy (push to main / manual run on main, after `check` + `workflows` pass): WIF auth, no keys. `changes` → `api-images` → `migrate` (Cloud Run job `fitlens-migrate`: `prisma migrate deploy`, then since 2026-12-05 the same job with `--args=npx,prisma,db,seed`: foods, exercises, coach notes, help-bot FAQ; before this prod was seeded by hand and last on 2026-11-18, so the help bot had an empty FAQ until the 2026-12-05 manual seed) → `api` → `web` → `app-update`. Job-level `permissions` (id-token/packages/actions only where needed).
- `changes`: diffs against the SHA of the last fully successful `ci-cd.yml` run on main from a push or manual run (none/unknown or `deploy_all` ⇒ everything; the first run after the switch deploys everything once). api = apps/api, packages/db, shared (domain, contracts, tsconfig, lockfile, root package.json, turbo.json), ci-cd.yml; web = apps/web + shared + ci-cd.yml; app = apps/mobile, packages/contracts. Skipped upstream jobs don't block web/app (`!contains(needs.*.result, 'failure')`).
- `api`: a shell step builds `--update-env-vars`/`--update-secrets` from repo vars: `AI_PROVIDER` picks the key secret; `APPLE_CLIENT_ID` set ⇒ Apple secrets mounted; `APP_STORE_IAP_ENABLED=true` ⇒ `APPLE_IAP_*` secrets + env `APPLE_APP_APPLE_ID` (var); `GOOGLE_PLAY_ENABLED=true` ⇒ `GOOGLE_PLAY_CREDENTIALS=metadata` + (with var `GOOGLE_RTDN_SERVICE_ACCOUNT`) `GOOGLE_RTDN_AUDIENCE=$API_PUBLIC_URL/api/billing/google`; `SMTP_USER` set ⇒ `SMTP_HOST` (var, default smtp.gmail.com) + `SMTP_USER` envs and `SMTP_PASS` secret (contact form; `setup.sh` asks for it as optional, `release-check.sh` requires it when the var is set); `PAYWALL_ENABLED`. Always `PUBLIC_URL API_PUBLIC_URL AUTH_COOKIE_DOMAIN`. `--min-instances ${API_MIN_INSTANCES:-1}`, `--max-instances ${API_MAX_INSTANCES:-3}`, `--cpu-boost`. Smoke: run.app `/api/health` + `$API_PUBLIC_URL/api/health`.
- `web`: Vercel CLI (`pull/build --prod/deploy --prebuilt`) when secret `VERCEL_TOKEN` (+ vars `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`); else ghcr image (build arg `NEXT_PUBLIC_API_URL`) + `WEB_DEPLOY_HOOK_URL`. `apps/web/vercel.json` disables Vercel's own Git deploys of `main` (PR previews stay).
- `app-update`: matrix `preview`/`production`; when `changes.app` and secret `EXPO_TOKEN`; `eas update --channel X --environment X`, message = push's head commit.
- `store-build` (manual, `store_build` ≠ none; after `check`): `eas build --platform --profile --no-wait` (+ `--auto-submit` when `submit` and production).
- 2026-11-17: `apps/mobile/app.json` version 0.4.0 (`userInterfaceStyle: automatic` for dark mode). runtimeVersion = appVersion, so OTA updates from this commit on reach only 0.4.0 store builds; 0.3.0 installs keep their JS until updated from the store. API changes in the same release are additive (MeDto.welcomeBack, new routes), so 0.3.0 keeps working.

## Provisioning and checks

- `infra/gcp/setup.sh` (idempotent): project/APIs/SAs/AR, Cloud SQL (default tier `db-custom-1-3840`, patches an existing instance + PITR), secrets incl. optional Apple (`.p8` from file) + App Store IAP key (`APPLE_IAP_PRIVATE_KEY_FILE`, key/issuer ids, `APPLE_APP_APPLE_ID` kept from the repo var on re-run) + `GOOGLE_PLAY=1` (Pub/Sub topic `play-rtdn`, publisher grant to google-play-developer-notifications@system, SA `play-rtdn@` with Pub/Sub agent token creator, push sub `play-rtdn-push` with OIDC audience = endpoint); enables pubsub + androidpublisher APIs, IAM, WIF, all repo vars, then `api-domain.sh`.
- `infra/gcp/api-domain.sh`: global HTTPS LB + serverless NEG + managed cert for `api.<site>` (Cloud Run domain mapping unsupported in asia-south1).
- `infra/release-check.sh`: read-only ✅/⚠️/❌ over GitHub vars/secrets, Secret Manager + IAM, SQL, Cloud Run, LB/cert/DNS, live API/web/CORS/Google redirect. `LIVE_ONLY=1` = live checks only (works on localhost).
- `infra/owner-setup.sh`: for the GitHub repo **admin** + Vercel owner (Tushar). Sets repo vars `API_PUBLIC_URL`, `AUTH_COOKIE_DOMAIN`, `API_MIN_INSTANCES`, `VERCEL_ORG_ID`/`VERCEL_PROJECT_ID` (via `vercel link` in apps/web), secret `VERCEL_TOKEN` (hidden prompt), Vercel env `NEXT_PUBLIC_API_URL` (Production), optional Vercel DNS A record for api.<site>; prints the Google OAuth redirect step. Refuses to run without repo admin.
- Access (2026-11-11): divyam070707@gmail.com has admin on GCP `fitlens-prod` but only push on the GitHub repo, so GitHub vars/secrets and Vercel go through owner-setup.sh.
- Runbook: `docs/RELEASE.md`.

## Docker

- `apps/api/Dockerfile`: node:22-alpine, `turbo@2 prune`, frozen install, build, `pnpm deploy --prod --legacy`; runner tini + node user + wget healthcheck; `migrate` target.
- `apps/web/Dockerfile`: Next standalone; build arg `NEXT_PUBLIC_API_URL`, optional runtime `API_INTERNAL_URL`.
- `docker-compose.yml`: postgres:17, redis:7, chainguard minio (untagged); profile `app` adds api/worker/web.

## Local

`scripts/local.mjs`: bootstrap (create `.env`, gen AUTH_SECRET, ports, compose up, migrate, seed if empty, sets `API_PUBLIC_URL` if missing, one env file: root `.env` only — the web loads it in dev via `next.config.ts` (`NEXT_PUBLIC_API_URL ||= API_PUBLIC_URL`), the app gets `EXPO_PUBLIC_API_URL` from the script at Expo start, an old generated `apps/mobile/.env` is deleted; `.env.example` trimmed to required / local services / optional), preflight, free, mobile, emulator, all, lite (`pnpm start:lite`: services + API only + Expo `--web`, app API URL localhost), stop. Helpers tested in `scripts/lib/*.test.mjs`. Machine quirks: Node 22 via nvm (`export PATH=$HOME/.nvm/versions/node/v22.22.0/bin:$PATH`), Redis on 6380.

## Env templates

`.env.example` covers API vars + web/test/ports. `.env.production.example` has the web/API URL trio + PAYWALL/App Store IAP/Google Play + `ADMIN_EMAILS` (production: GitHub repo variable or secret `ADMIN_EMAILS`; `ci-cd.yml` (job `api`) passes it with `;` separators, unset = Cloud Run value kept); still omits COACH_FREE/AI_PRO limits, AI model overrides, AUTH_DEV_LOGIN (defaults are right). Undocumented: web `APP_STORE_URL`/`PLAY_STORE_URL`/`NEXT_PUBLIC_SITE_URL` (docs/BLOG.md); mobile `EXPO_PUBLIC_API_URL`.

## Turbo

`turbo.json`: build `^build`, outputs dist/.next; test passes `TEST_DATABASE_URL`. Read installed turbo docs before changing config (AGENTS.md).

- 2026-11-26: `apps/mobile/app.json` expo-camera / expo-image-picker permission strings now also mention the profile photo (native change → takes effect in the next store build; 0.5.0 needs one anyway). Font packages changed (Inter added, Figtree removed) — JS only, OTA-safe.
- Support bot env (`.env.example`, docs/CHATBOT.md): `GEMINI_API_KEY` + `SUPPORT_GEMINI_MODEL` (the help bot's own Gemini model, never `AI_PROVIDER`; the API refuses to boot with a model and no key) and `SUPPORT_DAILY_LIMIT` (30/IP/day). Production: `ci-cd.yml` mounts the key only when the repo variable `SUPPORT_GEMINI_MODEL` is set.
- Gemini meal photos (2026-11-28): repo variable `GEMINI_PHOTOS_ENABLED=true` makes `ci-cd.yml` mount secret `GEMINI_API_KEY`; `infra/gcp/setup.sh` asks for it as optional (and grants the runtime SA access via OPTIONAL_SECRETS); `infra/release-check.sh` requires it when the variable is true. Env templates list `GEMINI_API_KEY`.
- One `GEMINI_API_KEY` serves both (2026-11-29 merge): `ci-cd.yml` mounts it once when `GEMINI_PHOTOS_ENABLED=true` or `SUPPORT_GEMINI_MODEL` is set; the key alone is valid (env only requires the key when a model ID is set; the bot uses the mock without a model). `release-check.sh` requires the key for either.
