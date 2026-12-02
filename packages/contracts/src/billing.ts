import { z } from "zod";

/**
 * FITR8 Pro billing (docs/PREMIUM.md). Purchases happen in the app through RevenueCat; the API
 * learns about them from RevenueCat's webhook and REST API.
 */

export type PlanName = "FREE" | "PRO";

/**
 * POST /api/billing/revenuecat — RevenueCat's webhook body. Only the fields we read are listed;
 * RevenueCat adds fields and event types without notice, so unknown keys pass through.
 */
export const RevenueCatWebhookSchema = z.object({
  api_version: z.string().optional(),
  event: z
    .object({
      id: z.string().min(1).max(128),
      type: z.string().min(1).max(64),
      app_user_id: z.string().max(256).nullish(),
      original_app_user_id: z.string().max(256).nullish(),
      aliases: z.array(z.string().max(256)).max(100).nullish(),
      transferred_from: z.array(z.string().max(256)).max(100).nullish(),
      transferred_to: z.array(z.string().max(256)).max(100).nullish(),
      entitlement_ids: z.array(z.string().max(128)).max(50).nullish(),
      product_id: z.string().max(256).nullish(),
      period_type: z.string().max(32).nullish(),
      store: z.string().max(32).nullish(),
      environment: z.string().max(32).nullish(),
      event_timestamp_ms: z.number().int().nonnegative(),
      expiration_at_ms: z.number().int().nonnegative().nullish(),
      grace_period_expiration_at_ms: z.number().int().nonnegative().nullish(),
    })
    .passthrough(),
});
export type RevenueCatWebhook = z.infer<typeof RevenueCatWebhookSchema>;

/** GET /api/billing and POST /api/billing/refresh — the caller's plan and today's limits. */
export interface BillingDto {
  plan: PlanName;
  /**
   * True until store billing (RevenueCat) is connected: the app buys with one tap through
   * POST /api/billing/test-purchase, no money involved. False: real App Store / Google Play purchases.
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
