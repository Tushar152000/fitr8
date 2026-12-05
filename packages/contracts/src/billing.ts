import { z } from "zod";

/**
 * FITR8 Premium billing (docs/PREMIUM.md). In the app, Premium is bought straight through the App
 * Store or Google Play (no middleman): the app sends the purchase here, the API checks it with the
 * store and keeps it current from the stores' server notifications. On the website it is bought with
 * Razorpay.
 */

export type PlanName = "FREE" | "PRO";

/**
 * A store subscription's state (domain `StoreStatus`): ACTIVE, GRACE (a charge failed, Premium stays
 * on while the store retries), BILLING_RETRY / ON_HOLD (still failing: Premium off until a charge
 * succeeds), PAUSED (Google), PENDING (payment not through yet), EXPIRED, REVOKED (refunded),
 * REPLACED (a newer purchase took over).
 */
export type StoreStatus =
  | "ACTIVE"
  | "GRACE"
  | "BILLING_RETRY"
  | "ON_HOLD"
  | "PAUSED"
  | "PENDING"
  | "EXPIRED"
  | "REVOKED"
  | "REPLACED";

/** GET /api/billing and POST /api/billing/refresh — the caller's plan and today's limits. */
export interface BillingDto {
  plan: PlanName;
  /**
   * True only in development before any real payments are connected: the app buys with one tap
   * through POST /api/billing/test-purchase, no money involved.
   */
  testPurchases: boolean;
  /** ISO; when Pro access ends (renews before then unless `willRenew` is false). */
  proUntil: string | null;
  lifetime: boolean;
  willRenew: boolean;
  /** Where it was bought (RAZORPAY = the website; APP_STORE, PLAY_STORE, TEST…), for "manage subscription". */
  store: string | null;
  /**
   * Website Premium (Razorpay) only: "trial" (free days, first charge at `proUntil`), "active",
   * "cancelling" (ends at `proUntil`, no more charges), "due" (a payment failed: locked until paid),
   * "ended"; null otherwise.
   */
  webStatus: WebStatus | null;
  /**
   * The App Store / Google Play subscription behind this account's store Premium, when there is one
   * (also when it gives no Premium right now, e.g. ON_HOLD: "fix your payment in Google Play").
   */
  storeStatus: StoreStatus | null;
  /** Yearly or monthly Premium, from the product bought; null on Free or when unknown. */
  period: "year" | "month" | null;
  limits: {
    /** Photo scans a day (meals and labels); 0 = Premium only for this user. */
    scans: number;
    /** Coach messages a day; 0 = Premium only for this user. */
    coach: number;
    labelScans: boolean;
    barcode: boolean;
    /** Custom reminders the user can keep. */
    reminders: number;
    /** The Workout tab (weekly plan, run/yoga days, training logs). */
    workouts: boolean;
    /** Settings → Privacy & data → "Export my data" (GET /api/export). */
    dataExport: boolean;
  };
}

// ── In-app purchases (App Store / Google Play, 2026-12-06) ────────────────

/**
 * The store products (App Store Connect / Google Play Console, docs/STORE.md); the same ids as domain
 * `APPLE_PRODUCTS` / `GOOGLE_PRODUCT` / `GOOGLE_BASE_PLANS` (a test in the API keeps them equal).
 * Apple: two auto-renewable subscriptions in one group. Google: one subscription, two base plans.
 */
export const STORE_PRODUCTS = {
  apple: { month: "fitr8_pro_monthly", year: "fitr8_pro_yearly" },
  google: { productId: "fitr8_pro", basePlans: { month: "monthly", year: "yearly" } },
} as const;

/**
 * GET /api/billing/store — what the app needs before selling: whether the API can check purchases
 * from this store (never sell when it can't: the user would pay and stay on Free), and the account
 * token to put on every purchase (Apple appAccountToken, Google obfuscatedAccountId).
 */
export interface StoreConfigDto {
  ios: boolean;
  android: boolean;
  /** A UUID tied to this FITR8 account only (no personal data). */
  accountToken: string;
}

/**
 * POST /api/billing/store/purchase — a purchase the app just made or restored. iOS sends the
 * StoreKit 2 transaction's signed JWS; Android the purchase token. The API verifies it with the store.
 */
export const StorePurchaseSchema = z.discriminatedUnion("platform", [
  z.object({
    platform: z.literal("ios"),
    signedTransaction: z
      .string()
      .min(32)
      .max(32_000)
      .regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/),
  }),
  z.object({
    platform: z.literal("android"),
    purchaseToken: z
      .string()
      .min(16)
      .max(4096)
      .regex(/^[A-Za-z0-9._:-]+$/),
  }),
]);
export type StorePurchaseInput = z.infer<typeof StorePurchaseSchema>;

/**
 * The purchase as the store reports it, and the account's Premium after it. The app finishes the
 * store transaction once it has this answer (a 409 too); on a network error or 5xx it keeps the
 * transaction and sends it again later, so a paid purchase is never lost.
 */
export interface StorePurchaseDto {
  status: StoreStatus;
  billing: BillingDto;
}

/** `details` of the 409 when the store subscription already belongs to another FITR8 account. */
export interface StoreOwnedElsewhereDetails {
  reason: "store_owned_elsewhere";
}

/** POST /api/billing/test-purchase — Premium without the store, while store billing isn't connected. */
export const TestPurchaseSchema = z.object({ period: z.enum(["month", "year"]) });
export type TestPurchaseInput = z.infer<typeof TestPurchaseSchema>;

/** Premium features (docs/PREMIUM.md); the app opens the Premium screen for each. */
export type PremiumFeature =
  "photo_scan" | "label_scan" | "barcode" | "coach" | "reminders" | "workouts" | "data_export";

/** `details` of a 402 from any route a free user can't use: open the Premium screen for `feature`. */
export interface ProRequiredDetails {
  reason: "pro_required";
  feature: PremiumFeature;
}

// ── Website Premium (Razorpay, 2026-12-02) ─────────────────────────────────

export type WebStatus = "trial" | "active" | "cancelling" | "due" | "ended";
export type WebPeriod = "month" | "year";

/** GET /api/billing/web — what the website's Premium page shows the signed-in user. */
export interface WebOfferDto {
  /** False until the API has Razorpay keys: the page shows "coming soon". */
  enabled: boolean;
  /** Razorpay key id for Checkout (public by design). */
  keyId: string | null;
  plans: { period: WebPeriod; amountPaise: number; trialDays: number }[];
  /** This account pays the team price (₹1). */
  team: boolean;
  /** A new subscription would start with the free trial. */
  trialEligible: boolean;
  /** The user's Premium now (same as GET /api/billing). */
  billing: BillingDto;
  /** A website subscription the user can cancel (not already ending), if any. */
  cancellable: boolean;
  /** Successful payments, newest first (up to 24). */
  payments: { id: string; amountPaise: number; paidAt: string; period: WebPeriod | null }[];
}

/** POST /api/billing/web/subscribe — start Razorpay Checkout for a plan. */
export const WebSubscribeSchema = z.object({ period: z.enum(["month", "year"]) });
export type WebSubscribeInput = z.infer<typeof WebSubscribeSchema>;

/** What Razorpay Checkout needs (prices come from the server, never the page). */
export interface WebSubscribeDto {
  subscriptionId: string;
  keyId: string;
  period: WebPeriod;
  /** First charge (0 during a free trial: only Razorpay's refundable check). */
  amountPaise: number;
  trialDays: number;
  prefill: { name: string | null; email: string | null };
}

/** POST /api/billing/web/verify — Checkout's success handler, checked with the key secret. */
export const WebVerifySchema = z.object({
  subscriptionId: z.string().regex(/^sub_[A-Za-z0-9]{6,40}$/),
  paymentId: z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/),
  signature: z.string().regex(/^[a-f0-9]{64}$/),
});
export type WebVerifyInput = z.infer<typeof WebVerifySchema>;
