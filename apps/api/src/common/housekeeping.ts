import type { Env } from "../config/env.js";

/**
 * Whether this process runs the hourly sweeps (account erase after 30 days, photo purge, expired
 * sessions). Worker processes always do. An API-only process does too when no worker can exist:
 * without REDIS_URL there is no queue and production deploys only `APP_ROLE=api` (2026-12-03:
 * before this, deleted accounts were never erased in production). The sweeps are idempotent, so
 * more than one instance running them is safe. Never in tests (they call `run()` themselves).
 */
export function runsHousekeeping(env: Pick<Env, "APP_ENV" | "APP_ROLE" | "REDIS_URL">): boolean {
  if (env.APP_ENV === "test") return false;
  return env.APP_ROLE !== "api" || !env.REDIS_URL;
}
