/**
 * FITR8 Premium (docs/PREMIUM.md): who has Premium, which of several sources decides, and the daily
 * limits per plan. Pure: the API's billing module persists the result.
 */

export type Plan = "FREE" | "PRO";

/** What we store per user. `lifetime` = a non-expiring purchase. */
export interface ProAccess {
  proUntil: Date | null;
  lifetime: boolean;
}

export function isPro(access: ProAccess | null | undefined, now = new Date()): boolean {
  if (!access) return false;
  return access.lifetime || (access.proUntil !== null && access.proUntil > now);
}

export const planOf = (access: ProAccess | null | undefined, now = new Date()): Plan =>
  isPro(access, now) ? "PRO" : "FREE";

/**
 * Where a user's Premium comes from (2026-12-05): each source keeps its own entitlement, so the
 * website and the stores never overwrite each other. STORE = App Store / Google Play,
 * WEB = the website (Razorpay), TEST = one-tap test purchases (development only).
 */
export type EntitlementSource = "STORE" | "WEB" | "TEST";

/** The source a stored `store` value belongs to (RAZORPAY → WEB, TEST → TEST, any store → STORE). */
export function sourceOfStore(store: string | null | undefined): EntitlementSource {
  if (store === "RAZORPAY") return "WEB";
  if (store === "TEST") return "TEST";
  return "STORE";
}

/**
 * The entitlement that decides a user's Premium when they have several: lifetime first, then the
 * active one that lasts longest. With none active, the one that ended last (for "Premium ended" /
 * "a payment is due"). Null for no rows.
 */
export function bestAccess<T extends ProAccess>(rows: readonly T[], now = new Date()): T | null {
  const until = (r: T) => r.proUntil?.getTime() ?? -Infinity;
  let best: T | null = null;
  for (const r of rows) {
    if (!best) {
      best = r;
      continue;
    }
    const [a, b] = [isPro(r, now), isPro(best, now)];
    if (a !== b) {
      if (a) best = r;
      continue;
    }
    if (r.lifetime !== best.lifetime) {
      if (r.lifetime) best = r;
      continue;
    }
    if (until(r) > until(best)) best = r;
  }
  return best;
}

// ── Limits ─────────────────────────────────────────────────────────────────

/** Premium features a free user can hit; the app opens the Premium screen for each (docs/PREMIUM.md). */
export const PREMIUM_FEATURES = [
  "photo_scan",
  "label_scan",
  "barcode",
  "coach",
  "reminders",
  "workouts",
] as const;
export type PremiumFeature = (typeof PREMIUM_FEATURES)[number];

/** Custom reminders: the free plan, and Premium's fair-use cap. */
export const FREE_REMINDERS = 3;
export const PREMIUM_REMINDERS = 50;

export interface LimitConfig {
  /** Premium photo scans a day: fair use (AI_PRO_DAILY_LIMIT). */
  proScans: number;
  /** Premium coach messages a day (COACH_DAILY_LIMIT). */
  proCoach: number;
}

export interface DailyLimits {
  /** Photo scans a day (meals and nutrition labels). 0 = a Premium feature for this user. */
  scans: number;
  /** Coach messages a day. 0 = a Premium feature for this user. */
  coach: number;
  /** Photographing nutrition labels. */
  labelScans: boolean;
  /** Looking up packaged food by barcode. */
  barcode: boolean;
  /** Custom reminders the user can keep. */
  reminders: number;
  /** The Workout tab: weekly plan, run/yoga days, training logs (/api/training). */
  workouts: boolean;
  /** Self-serve CSV export (GET /api/export; 2026-12-01). Free users can still ask by email. */
  dataExport: boolean;
}

/**
 * Limits for a plan (docs/PREMIUM.md "Rules"): free users get no AI photo scans, coach or barcode,
 * and 3 custom reminders; Premium gets all of them with fair-use limits.
 */
export function dailyLimits(plan: Plan, cfg: LimitConfig): DailyLimits {
  return plan === "PRO"
    ? {
        scans: cfg.proScans,
        coach: cfg.proCoach,
        labelScans: true,
        barcode: true,
        reminders: PREMIUM_REMINDERS,
        workouts: true,
        dataExport: true,
      }
    : {
        scans: 0,
        coach: 0,
        labelScans: false,
        barcode: false,
        reminders: FREE_REMINDERS,
        workouts: false,
        dataExport: false,
      };
}

/** Days of Premium a test purchase gives (development only, before real payments are connected). */
export const TEST_PURCHASE_DAYS = { month: 30, year: 365 } as const;

export * from "./razorpay.js";
export * from "./store.js";
