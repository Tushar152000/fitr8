/**
 * FITR8 Premium bought on the website with Razorpay subscriptions (docs/PREMIUM.md, 2026-12-02).
 * Pure rules: prices, the free trial, the team's ₹1 price, and how a subscription's state turns
 * into Premium access. The API's billing module talks to Razorpay and stores the result.
 */

export type WebPeriod = "month" | "year";

/** Launch prices in paise (₹189/month, ₹1,999/year). */
export const WEB_PRICES_PAISE: Record<WebPeriod, number> = { month: 18_900, year: 199_900 };

/** The team's price for any plan (₹1, the smallest amount Razorpay takes): real money, real flow. */
export const TEAM_PRICE_PAISE = 100;

/** Days of free Premium before the first charge, once per account (not for the team). */
export const WEB_TRIAL_DAYS = 30;

/**
 * Billing cycles a subscription is created with (Razorpay needs a number): five years either way.
 * After the last one it completes and the user subscribes again.
 *
 * Razorpay only offers card, UPI AutoPay and e-mandate when the whole subscription ends within the
 * mandate's lifetime (measured on live 2026-12-02: 9 years worked, 10 showed "no payment method"), so
 * keep this well under that, trial included (`MAX_SUBSCRIPTION_MONTHS`).
 */
export const SUBSCRIPTION_CYCLES: Record<WebPeriod, number> = { month: 60, year: 5 };

/** The longest a subscription may run, trial included, and still be payable by autopay. */
export const MAX_SUBSCRIPTION_MONTHS = 8 * 12;

/** What one subscription costs this user. */
export const webPrice = (period: WebPeriod, team: boolean): number =>
  team ? TEAM_PRICE_PAISE : WEB_PRICES_PAISE[period];

/**
 * Whether a user pays the team price: their email is on the list AND the sign-in provider verified
 * it (Google or Apple). Never trust an unverified address, or anyone could claim one.
 */
export function isTeamMember(
  user: { email: string | null; emailVerified: Date | null },
  teamEmails: readonly string[],
): boolean {
  if (!user.email || !user.emailVerified) return false;
  const email = user.email.trim().toLowerCase();
  return teamEmails.some((e) => e.trim().toLowerCase() === email);
}

/** Subscription states (Razorpay's, as stored). */
export type SubscriptionStatus =
  | "created"
  | "authenticated"
  | "active"
  | "pending"
  | "halted"
  | "cancelled"
  | "completed"
  | "expired"
  | "paused";

/** Statuses that mean the user once set up payment (so they have had their trial). */
const SET_UP: ReadonlySet<string> = new Set([
  "authenticated",
  "active",
  "pending",
  "halted",
  "cancelled",
  "completed",
  "expired",
  "paused",
]);

/** A free trial is for a first subscription only, and never for the team (they pay ₹1 at once). */
export function trialEligible(history: readonly { status: string }[], team: boolean): boolean {
  return !team && !history.some((s) => SET_UP.has(s.status));
}

/** The stored state of one subscription. */
export interface SubscriptionState {
  status: string;
  /** End of the free trial, when this subscription started with one. */
  trialEndsAt: Date | null;
  /** End of the paid period (Razorpay `current_end`). */
  currentEnd: Date | null;
  /** When the subscription ended (Razorpay `ended_at`). */
  endedAt: Date | null;
  /** We asked Razorpay to cancel at the end of the current period. */
  cancelAtPeriodEnd: boolean;
}

export interface SubscriptionAccess {
  /** Premium until this moment; null = none from this subscription. */
  proUntil: Date | null;
  /** It will charge again (and so renew) unless something fails. */
  willRenew: boolean;
}

const later = (a: Date | null, b: Date | null) => (!a ? b : !b ? a : a > b ? a : b);
const earlier = (a: Date | null, b: Date | null) => (!a ? b : !b ? a : a < b ? a : b);

/**
 * Premium from one subscription (user: "when a payment is due, lock Premium until it's paid"):
 * - created: checkout not finished → nothing.
 * - authenticated: payment set up, first charge later → the free trial, if it had one.
 * - active: paid → until the end of the paid period (`currentEnd`); renews unless cancelled.
 * - pending / halted / paused: a charge is due and not paid → locked now, back once it's paid.
 * - cancelled: keeps what was paid for (or the trial) up to when it ended; no renewal.
 * - completed / expired: the last paid period, no renewal.
 */
export function accessFromSubscription(s: SubscriptionState, now: Date): SubscriptionAccess {
  switch (s.status) {
    case "authenticated":
      return { proUntil: s.trialEndsAt, willRenew: s.trialEndsAt !== null && !s.cancelAtPeriodEnd };
    case "active":
      return { proUntil: later(s.currentEnd, s.trialEndsAt), willRenew: !s.cancelAtPeriodEnd };
    case "pending":
    case "halted":
    case "paused":
      return { proUntil: earlier(s.currentEnd, now), willRenew: false };
    case "cancelled":
      return {
        proUntil: later(earlier(s.currentEnd, s.endedAt ?? s.currentEnd), s.trialEndsAt),
        willRenew: false,
      };
    case "completed":
    case "expired":
      return { proUntil: earlier(s.currentEnd, s.endedAt ?? s.currentEnd), willRenew: false };
    default:
      return { proUntil: null, willRenew: false };
  }
}

/** A user's Premium across all their subscriptions: the latest end wins. */
export function accessFromSubscriptions(
  subs: readonly SubscriptionState[],
  now: Date,
): SubscriptionAccess {
  let best: SubscriptionAccess = { proUntil: null, willRenew: false };
  for (const s of subs) {
    const a = accessFromSubscription(s, now);
    if (!a.proUntil) continue;
    if (!best.proUntil || a.proUntil > best.proUntil) best = a;
    else if (a.proUntil.getTime() === best.proUntil.getTime() && a.willRenew) best = a;
  }
  return best;
}

/** Statuses that can still change on Razorpay's side (worth re-reading). */
export const LIVE_STATUSES: readonly string[] = [
  "created",
  "authenticated",
  "active",
  "pending",
  "halted",
  "paused",
];
