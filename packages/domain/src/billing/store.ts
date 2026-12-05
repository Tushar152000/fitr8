/**
 * FITR8 Premium bought in the app through the App Store or Google Play, with no middleman
 * (docs/PREMIUM.md, 2026-12-06). Pure rules: the product ids, and how each store's own report of a
 * subscription turns into Premium access. The API's billing module verifies the store's signed data
 * or reads the store's API, then stores what these functions return.
 */

/** The two stores. Stored as `store` on subscriptions and entitlements. */
export type StoreName = "APP_STORE" | "PLAY_STORE";

/**
 * One store subscription's state, the same words for both stores:
 * - ACTIVE: paid (or in a free trial) until `expiresAt`; renews unless `willRenew` is false.
 * - GRACE: a renewal charge failed and the store keeps Premium on while it retries (grace period).
 * - BILLING_RETRY: Apple, after the grace period: the charge still fails, Premium is off, the store
 *   keeps retrying and Premium comes back when a charge succeeds.
 * - ON_HOLD: Google's account hold: the same as BILLING_RETRY.
 * - PAUSED: Google: the user paused renewals; Premium is off until it resumes.
 * - PENDING: Google: the first payment hasn't gone through yet (slow payment methods). No Premium.
 * - EXPIRED: ended (cancelled, failed for good, or a pending payment that never completed).
 * - REVOKED: refunded or charged back; Premium ends at once.
 * - REPLACED: Google: a newer purchase (a plan change or resubscribing) took over from this one.
 */
export const STORE_STATUSES = [
  "ACTIVE",
  "GRACE",
  "BILLING_RETRY",
  "ON_HOLD",
  "PAUSED",
  "PENDING",
  "EXPIRED",
  "REVOKED",
  "REPLACED",
] as const;
export type StoreStatus = (typeof STORE_STATUSES)[number];

/** Statuses the store may still move on its own (renew, recover, resume, complete). */
export const LIVE_STORE_STATUSES: readonly StoreStatus[] = [
  "ACTIVE",
  "GRACE",
  "BILLING_RETRY",
  "ON_HOLD",
  "PAUSED",
  "PENDING",
];

/**
 * Product ids, set up in App Store Connect and Google Play Console (docs/STORE.md). Apple: two
 * auto-renewable subscriptions in one subscription group (so changing plan is an upgrade or a
 * downgrade of one subscription). Google: one subscription with two base plans, so Google Play's own
 * subscription page can switch between them.
 */
export const APPLE_PRODUCTS = { month: "fitr8_pro_monthly", year: "fitr8_pro_yearly" } as const;
export const GOOGLE_PRODUCT = "fitr8_pro";
export const GOOGLE_BASE_PLANS = { month: "monthly", year: "yearly" } as const;

export type StorePeriod = keyof typeof APPLE_PRODUCTS;

/** The plan length of a product (Apple product id, or Google base plan id); null when not ours. */
export function storePeriod(
  store: StoreName,
  productOrPlan: string | null | undefined,
): StorePeriod | null {
  const ids: Record<StorePeriod, string> =
    store === "APP_STORE" ? APPLE_PRODUCTS : GOOGLE_BASE_PLANS;
  for (const period of Object.keys(ids) as StorePeriod[]) {
    if (ids[period] === productOrPlan) return period;
  }
  return null;
}

/** What we store for one store subscription, from the store's latest report. */
export interface StoreState {
  status: StoreStatus;
  /** Premium until this moment (the paid period, or the grace period). Null: no Premium from it. */
  accessUntil: Date | null;
  /** End of the current period as the store reports it (for "renews on" / "ended on"). */
  expiresAt: Date | null;
  /** It will charge again: renewing, or retrying a failed charge. */
  willRenew: boolean;
  /** The current period is a free trial. */
  trial: boolean;
  /** The plan it switches to at the next renewal (a downgrade or a scheduled change), if any. */
  nextPeriod: StorePeriod | null;
}

const date = (ms: number | string | null | undefined): Date | null => {
  if (ms === null || ms === undefined || ms === "") return null;
  const d = new Date(typeof ms === "string" && /^\d+$/.test(ms) ? Number(ms) : ms);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Access only while the end is ahead. */
const until = (end: Date | null, now: Date): Date | null => (end && end > now ? end : null);

// ── App Store ──────────────────────────────────────────────────────────────

/**
 * The fields of Apple's decoded, verified data these rules read (App Store Server API
 * `JWSTransactionDecodedPayload`, `JWSRenewalInfoDecodedPayload` and the subscription status).
 */
export interface AppleTransaction {
  productId?: string;
  expiresDate?: number;
  revocationDate?: number;
  /** 1 introductory offer, 2 promotional, 3 offer code, 4 win-back. */
  offerType?: number;
  /** FREE_TRIAL, PAY_AS_YOU_GO, PAY_UP_FRONT, ONE_TIME. */
  offerDiscountType?: string;
  /** Milliunits; 0 for a free trial. */
  price?: number;
}

export interface AppleRenewal {
  /** 1 on, 0 off. */
  autoRenewStatus?: number;
  autoRenewProductId?: string;
  isInBillingRetryPeriod?: boolean;
  gracePeriodExpiresDate?: number;
}

/** Apple's subscription status: 1 active, 2 expired, 3 billing retry, 4 grace period, 5 revoked. */
export type AppleStatusCode = 1 | 2 | 3 | 4 | 5;

/**
 * An App Store subscription's state from its latest transaction and renewal info, plus the status
 * from the App Store Server API (the authority; without it the dates decide). A revoked transaction
 * (refund, Family Sharing removed) ends Premium at once.
 */
export function appleState(
  input: { status?: number | null; transaction: AppleTransaction; renewal?: AppleRenewal | null },
  now = new Date(),
): StoreState {
  const { transaction: tx, renewal } = input;
  const expiresAt = date(tx.expiresDate);
  const grace = date(renewal?.gracePeriodExpiresDate);
  const autoRenew = renewal ? renewal.autoRenewStatus === 1 : true;
  const trial =
    tx.offerType === 1 &&
    (tx.offerDiscountType === "FREE_TRIAL" ||
      (tx.offerDiscountType === undefined && tx.price === 0));
  const next =
    renewal?.autoRenewProductId && renewal.autoRenewProductId !== tx.productId
      ? storePeriod("APP_STORE", renewal.autoRenewProductId)
      : null;
  const base = { expiresAt, trial, nextPeriod: next };

  const status = input.status ?? null;
  if (tx.revocationDate || status === 5) {
    return { ...base, status: "REVOKED", accessUntil: null, willRenew: false, trial: false };
  }
  if (
    status === 4 ||
    (status === null && grace && grace > now && renewal?.isInBillingRetryPeriod)
  ) {
    // Grace period: Premium stays on until it ends while Apple retries the charge.
    const end = grace && expiresAt && grace < expiresAt ? expiresAt : (grace ?? expiresAt);
    const access = until(end, now);
    return access
      ? { ...base, status: "GRACE", accessUntil: access, willRenew: true, trial: false }
      : { ...base, status: "BILLING_RETRY", accessUntil: null, willRenew: true, trial: false };
  }
  if (
    status === 3 ||
    (status === null && renewal?.isInBillingRetryPeriod && !until(expiresAt, now))
  ) {
    return { ...base, status: "BILLING_RETRY", accessUntil: null, willRenew: true, trial: false };
  }
  if (status === 2) {
    return { ...base, status: "EXPIRED", accessUntil: null, willRenew: false, trial: false };
  }
  // Active (status 1, or no status and the period still running).
  const access = until(expiresAt, now);
  if (!access)
    return { ...base, status: "EXPIRED", accessUntil: null, willRenew: false, trial: false };
  return { ...base, status: "ACTIVE", accessUntil: access, willRenew: autoRenew };
}

// ── Google Play ────────────────────────────────────────────────────────────

/** The fields of a Google Play Developer API `SubscriptionPurchaseV2` these rules read. */
export interface GoogleSubscription {
  subscriptionState?: string;
  acknowledgementState?: string;
  linkedPurchaseToken?: string;
  testPurchase?: object;
  externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
  outOfAppPurchaseContext?: {
    expiredExternalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
    expiredPurchaseToken?: string;
  };
  lineItems?: GoogleLineItem[];
}

export interface GoogleLineItem {
  productId?: string;
  /** RFC 3339. */
  expiryTime?: string;
  latestSuccessfulOrderId?: string;
  autoRenewingPlan?: { autoRenewEnabled?: boolean };
  offerDetails?: { basePlanId?: string; offerId?: string };
  offerPhase?: {
    freeTrial?: object;
    introductoryPrice?: object;
    basePrice?: object;
    prorationPeriod?: object;
  };
  deferredItemReplacement?: { productId?: string };
}

/** The line item that decides access: ours, with the latest expiry. */
export function googleLineItem(sub: GoogleSubscription): GoogleLineItem | null {
  const ours = (sub.lineItems ?? []).filter((li) => li.productId === GOOGLE_PRODUCT);
  let best: GoogleLineItem | null = null;
  for (const li of ours) {
    const t = date(li.expiryTime)?.getTime() ?? -Infinity;
    if (!best || t > (date(best.expiryTime)?.getTime() ?? -Infinity)) best = li;
  }
  return best;
}

/**
 * A Google Play subscription's state from subscriptionsv2.get. `revokedOrderId`: an order Google
 * told us was voided (refund, chargeback); while it's still the latest paid order, Premium is off.
 * `replaced`: a newer purchase token links to this one (plan change, resubscribe).
 */
export function googleState(
  sub: GoogleSubscription,
  opts: { revokedOrderId?: string | null; replaced?: boolean } = {},
  now = new Date(),
): StoreState {
  const li = googleLineItem(sub);
  const expiresAt = date(li?.expiryTime);
  const trial = Boolean(li?.offerPhase?.freeTrial);
  // A scheduled plan change names only the product (one product for both plans), not the base plan
  // it moves to, so Google never tells us the next period ahead of time.
  const base = { expiresAt, trial, nextPeriod: null };
  const off = (status: StoreStatus, willRenew = false): StoreState => ({
    ...base,
    status,
    accessUntil: null,
    willRenew,
    trial: false,
  });

  if (opts.replaced) return off("REPLACED");
  if (!li) return off("EXPIRED");
  if (opts.revokedOrderId && li.latestSuccessfulOrderId === opts.revokedOrderId)
    return off("REVOKED");

  const autoRenew = li.autoRenewingPlan?.autoRenewEnabled === true;
  switch (sub.subscriptionState) {
    case "SUBSCRIPTION_STATE_ACTIVE":
    case "SUBSCRIPTION_STATE_CANCELED": {
      const access = until(expiresAt, now);
      if (!access) return off("EXPIRED");
      const renews = sub.subscriptionState === "SUBSCRIPTION_STATE_ACTIVE" && autoRenew;
      return { ...base, status: "ACTIVE", accessUntil: access, willRenew: renews };
    }
    case "SUBSCRIPTION_STATE_IN_GRACE_PERIOD": {
      // Google moves expiryTime to the end of the grace period while it retries.
      const access = until(expiresAt, now);
      return access
        ? { ...base, status: "GRACE", accessUntil: access, willRenew: true, trial: false }
        : off("ON_HOLD", true);
    }
    case "SUBSCRIPTION_STATE_ON_HOLD":
      return off("ON_HOLD", true);
    case "SUBSCRIPTION_STATE_PAUSED":
      return off("PAUSED", true);
    case "SUBSCRIPTION_STATE_PENDING":
      return off("PENDING");
    default:
      // EXPIRED, PENDING_PURCHASE_CANCELED, and any state Google adds later: no Premium.
      return off("EXPIRED");
  }
}

/** The account token we put on the purchase (`obfuscatedAccountId`), when there is one. */
export function googleAccountToken(sub: GoogleSubscription): string | null {
  return (
    sub.externalAccountIdentifiers?.obfuscatedExternalAccountId ??
    sub.outOfAppPurchaseContext?.expiredExternalAccountIdentifiers?.obfuscatedExternalAccountId ??
    null
  );
}

/** A store state's environment word: SANDBOX for test purchases, else PRODUCTION. */
export const googleEnvironment = (sub: GoogleSubscription) =>
  sub.testPurchase ? "SANDBOX" : "PRODUCTION";

/** Apple's environment ("Sandbox", "Production", "Xcode"…) in our words. */
export const appleEnvironment = (env: string | null | undefined) =>
  env === "Production" ? "PRODUCTION" : "SANDBOX";

/** UUID v1–v8, the form Apple requires for appAccountToken (and we reuse for Google). */
export const ACCOUNT_TOKEN_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
