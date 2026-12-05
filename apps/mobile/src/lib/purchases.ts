import { STORE_PRODUCTS, type BillingDto, type StoreConfigDto, type StorePurchaseDto } from "@fitr8/contracts";
import { requireOptionalNativeModule } from "expo";
import type {
  ProductSubscription,
  ProductSubscriptionAndroid,
  ProductSubscriptionIOS,
  Purchase,
  PurchaseError,
} from "expo-iap";
import { Linking, Platform } from "react-native";
import { api, ApiError } from "./api";
import { setKnownPlan } from "./known-plan";
import { billingQuery } from "./queries";
import { queryClient } from "./query";

/**
 * FITR8 Premium bought in the app, straight through the App Store (StoreKit 2) and Google Play
 * Billing with expo-iap; no middleman (docs/PREMIUM.md, 2026-12-06).
 *
 * The server is the only judge: every purchase the store reports (bought here, restored, renewed,
 * approved later through Ask to Buy, a slow Google Play payment that went through, one left
 * unfinished when the app closed) is sent to POST /api/billing/store/purchase, and the store
 * transaction is finished only once the server has answered. If the server can't be reached, the
 * transaction stays open: iOS hands it back on the next launch, and on Android it stays
 * unacknowledged and is sent again from `reconcile`. A paid purchase is never lost or charged twice.
 *
 * Every purchase carries the account's token (Apple appAccountToken, Google obfuscatedAccountId), so
 * the store's own notifications name the FITR8 account that bought. Without the native module
 * (Expo Go, the web preview, an older development build) or while the server can't check this
 * store, nothing is sold and the Premium screen only offers "Check again".
 */

type ExpoIap = typeof import("expo-iap");

/** The native module is in this build (expo-iap needs a development or store build). */
export const purchasesAvailable = Platform.OS !== "web" && requireOptionalNativeModule("ExpoIap") !== null;

let iapModule: ExpoIap | null = null;
function iap(): ExpoIap {
  // Loaded lazily: only builds that have the native module ever touch it.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  iapModule ??= require("expo-iap") as ExpoIap;
  return iapModule;
}

const APPLE_SKUS: string[] = [STORE_PRODUCTS.apple.month, STORE_PRODUCTS.apple.year];
const GOOGLE_SKU = STORE_PRODUCTS.google.productId;
const isOurs = (p: Purchase) => (Platform.OS === "ios" ? APPLE_SKUS.includes(p.productId) : p.productId === GOOGLE_SKU);

export type Period = "year" | "month";

export interface ProPlan {
  period: Period;
  /** The store's formatted price, e.g. "₹2,299.00". */
  price: string;
  /** In major units (rupees), for "per month" maths. */
  amount: number;
  currency: string;
  /** Days of free trial this store account can still get, else null. */
  trialDays: number | null;
  /** Apple product id, or Google `fitr8_pro`. */
  sku: string;
  /** Google: the offer to buy (the trial offer when offered, else the base plan). */
  offerToken?: string;
}

// ── Session ──────────────────────────────────────────────────────────────

let signedIn = false;
let connected: Promise<boolean> | null = null;
let config: Promise<StoreConfigDto> | null = null;
/** Purchases being sent to the server (by token): a repeat event shares the first send. */
const sending = new Map<string, Promise<SendResult>>();
/** The buy flow waiting for its purchase to come back from the store. */
let waiter: ((outcome: BuyOutcome) => void) | null = null;

/** The server's config for this account (which stores it can check, the account token). */
function storeConfig(): Promise<StoreConfigDto> {
  config ??= api<StoreConfigDto>("/api/billing/store").catch((err: unknown) => {
    config = null;
    throw err;
  });
  return config;
}

/** The server can verify purchases from this phone's store. */
async function serverSells(): Promise<boolean> {
  const c = await storeConfig();
  return Platform.OS === "ios" ? c.ios : c.android;
}

/** Connects to the store once and listens for purchases for the rest of the app's life. */
function connect(): Promise<boolean> {
  if (!purchasesAvailable) return Promise.resolve(false);
  connected ??= (async () => {
    const m = iap();
    m.purchaseUpdatedListener((purchase) => void onPurchase(purchase));
    m.purchaseErrorListener((error) => onPurchaseError(error));
    await m.initConnection();
    return true;
  })().catch(() => {
    connected = null;
    return false;
  });
  return connected;
}

/** After sign-in: connect, and send anything the store holds that the server may not know yet. */
export async function identifyPurchaser(_userId: string) {
  signedIn = true;
  config = null;
  if (!(await connect())) return;
  await reconcile().catch(() => undefined);
}

/** On sign-out: purchases are no longer sent (or finished) until someone signs in again. */
export async function forgetPurchaser() {
  signedIn = false;
  config = null;
  waiter = null;
}

// ── Plans ────────────────────────────────────────────────────────────────

/** Yearly first, then monthly, with this store account's prices and trial. [] when not selling. */
export async function proPlans(): Promise<ProPlan[]> {
  if (!(await connect()) || !(await serverSells())) return [];
  const m = iap();
  const skus = Platform.OS === "ios" ? APPLE_SKUS : [GOOGLE_SKU];
  const products = ((await m.fetchProducts({ skus, type: "subs" })) ?? []) as ProductSubscription[];
  const plans =
    Platform.OS === "ios"
      ? await applePlans(products as ProductSubscriptionIOS[])
      : googlePlans(products as ProductSubscriptionAndroid[]);
  return plans.sort((a, b) => (a.period === b.period ? 0 : a.period === "year" ? -1 : 1));
}

const UNIT_DAYS: Record<string, number> = { day: 1, week: 7, month: 30, year: 365 };

async function applePlans(products: ProductSubscriptionIOS[]): Promise<ProPlan[]> {
  const plans: ProPlan[] = [];
  const eligible = new Map<string, boolean>();
  for (const p of products) {
    const period = p.id === STORE_PRODUCTS.apple.year ? "year" : p.id === STORE_PRODUCTS.apple.month ? "month" : null;
    if (!period) continue;
    let trialDays: number | null = null;
    if (p.introductoryPricePaymentModeIOS === "free-trial" && p.introductoryPriceSubscriptionPeriodIOS) {
      // Apple gives the intro offer once per subscription group per Apple ID: show it only if this
      // Apple ID can still get it.
      const group = p.subscriptionGroupIdIOS ?? "";
      if (!eligible.has(group)) {
        eligible.set(
          group,
          await iap()
            .isEligibleForIntroOfferIOS(group)
            .catch(() => false),
        );
      }
      if (eligible.get(group)) {
        const n = Number(p.introductoryPriceNumberOfPeriodsIOS ?? 1) || 1;
        trialDays = (UNIT_DAYS[p.introductoryPriceSubscriptionPeriodIOS] ?? 0) * n || null;
      }
    }
    plans.push({
      period,
      price: p.displayPrice,
      amount: p.price ?? 0,
      currency: p.currency,
      trialDays,
      sku: p.id,
    });
  }
  return plans;
}

/** "P30D", "P1M", "P1W", "P1Y" → days. */
function isoDays(period: string): number | null {
  const m = /^P(\d+)([DWMY])$/.exec(period);
  if (!m) return null;
  return Number(m[1]) * ({ D: 1, W: 7, M: 30, Y: 365 } as const)[m[2] as "D" | "W" | "M" | "Y"];
}

function googlePlans(products: ProductSubscriptionAndroid[]): ProPlan[] {
  const product = products.find((p) => p.id === GOOGLE_SKU);
  if (!product) return [];
  const plans: ProPlan[] = [];
  for (const period of ["year", "month"] as const) {
    const basePlan = STORE_PRODUCTS.google.basePlans[period];
    // Google lists only the offers this account may get: a free-trial offer when eligible, and
    // always the base plan itself.
    const offers = product.subscriptionOffers.filter((o) => o.basePlanIdAndroid === basePlan && o.offerTokenAndroid);
    const phases = (o: (typeof offers)[number]) => o.pricingPhasesAndroid?.pricingPhaseList ?? [];
    const trialOffer = offers.find((o) => phases(o).some((ph) => ph.priceAmountMicros === "0"));
    const offer = trialOffer ?? offers.find((o) => phases(o).length === 1) ?? offers[0];
    if (!offer) continue;
    const recurring = phases(offer).find((ph) => ph.priceAmountMicros !== "0") ?? phases(offer).at(-1);
    if (!recurring) continue;
    const free = phases(offer).find((ph) => ph.priceAmountMicros === "0");
    plans.push({
      period,
      price: recurring.formattedPrice,
      amount: Number(recurring.priceAmountMicros) / 1_000_000,
      currency: recurring.priceCurrencyCode,
      trialDays: free ? isoDays(free.billingPeriod) : null,
      sku: GOOGLE_SKU,
      offerToken: offer.offerTokenAndroid!,
    });
  }
  return plans;
}

// ── Sending purchases to the server ──────────────────────────────────────

type SendResult =
  { kind: "ok"; dto: StorePurchaseDto } | { kind: "elsewhere" } | { kind: "invalid" } | { kind: "unreachable" };

/** Holds the server's answer and, when Premium is on, refetches everything it gates. */
async function applyBilling(billing: BillingDto) {
  queryClient.setQueryData(billingQuery.queryKey, billing);
  if (billing.plan === "PRO") {
    setKnownPlan("PRO");
    await queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "billing" }).catch(() => undefined);
  }
}

/** Finishes a store transaction (iOS: off the queue; Android: acknowledged). Never throws. */
async function finish(purchase: Purchase) {
  await iap()
    .finishTransaction({ purchase, isConsumable: false })
    .catch(() => undefined); // already finished / acknowledged by the server
}

/**
 * Sends one purchase to the server and finishes it once the server has answered for good (a 200
 * that isn't pending, a 409, a 422). On a network error or 5xx it stays open for a retry.
 */
function send(purchase: Purchase): Promise<SendResult> {
  const token = purchase.purchaseToken;
  if (!token) return Promise.resolve({ kind: "invalid" });
  let run = sending.get(token);
  if (run) return run;
  run = (async (): Promise<SendResult> => {
    try {
      const body =
        Platform.OS === "ios"
          ? { platform: "ios", signedTransaction: token }
          : { platform: "android", purchaseToken: token };
      const dto = await api<StorePurchaseDto>("/api/billing/store/purchase", { json: body });
      if (dto.status !== "PENDING") await finish(purchase);
      await applyBilling(dto.billing);
      return { kind: "ok", dto };
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        await finish(purchase);
        return { kind: "elsewhere" };
      }
      if (err instanceof ApiError && (err.status === 422 || err.status === 400)) {
        await finish(purchase);
        return { kind: "invalid" };
      }
      return { kind: "unreachable" };
    }
  })().finally(() => sending.delete(token));
  sending.set(token, run);
  return run;
}

/** Every purchase the store reports goes through here. */
async function onPurchase(purchase: Purchase) {
  if (!signedIn || !isOurs(purchase)) return; // not finished: handled after the next sign-in
  if (purchase.purchaseState === "pending") {
    // Google Play: a payment still processing. Not finished (Google forbids it); the server hears
    // when it completes, and this listener gets the purchase again.
    waiter?.("pending");
    return;
  }
  const result = await send(purchase);
  if (!waiter) return;
  if (result.kind === "ok")
    waiter(result.dto.status === "PENDING" ? "pending" : result.dto.billing.plan === "PRO" ? "bought" : "unconfirmed");
  else if (result.kind === "elsewhere") waiter("elsewhere");
  else if (result.kind === "invalid") waiter("failed");
  else waiter("unconfirmed");
}

function onPurchaseError(error: Pick<PurchaseError, "message"> & { code?: PurchaseError["code"] }) {
  if (!waiter) return;
  const code = String(error.code);
  if (code === "user-cancelled") waiter("cancelled");
  else if (code === "deferred-payment" || code === "pending") waiter("pending");
  else if (code === "already-owned") waiter("owned");
  else waiter("failed");
}

/**
 * Sends what the store holds that the server may not know: purchases left unacknowledged
 * (Android) and, when the server says Free, every active subscription on this store account (a
 * purchase whose answer never arrived). A 409 here is silent: someone else's subscription.
 */
async function reconcile() {
  if (!signedIn || !(await serverSells().catch(() => false))) return;
  const purchases = (await iap().getAvailablePurchases({ onlyIncludeActiveItemsIOS: true })) ?? [];
  const plan = queryClient.getQueryData<BillingDto>(billingQuery.queryKey)?.plan;
  for (const p of purchases.filter(isOurs)) {
    const unacked = Platform.OS === "android" && "isAcknowledgedAndroid" in p && p.isAcknowledgedAndroid === false;
    if (unacked || plan !== "PRO") await send(p);
  }
}

// ── Buying and restoring ─────────────────────────────────────────────────

/**
 * - bought: the server confirmed Premium.
 * - pending: the payment waits (Ask to Buy, a Google Play payment still processing).
 * - unconfirmed: the store charged but the server hasn't confirmed yet (no error, no second purchase).
 * - cancelled: the person closed the store sheet.
 * - elsewhere: this store account's subscription belongs to another FITR8 account.
 * - owned: the store says this account already has it (restore instead).
 * - failed: nothing was charged.
 */
export type BuyOutcome = "bought" | "pending" | "unconfirmed" | "cancelled" | "elsewhere" | "owned" | "failed";

/** How long the buy flow waits for the store to report the purchase after its sheet closes. */
const PURCHASE_EVENT_MS = 120_000;

export async function buyPlan(plan: ProPlan): Promise<BuyOutcome> {
  if (!(await connect())) return "failed";
  const { accountToken } = await storeConfig();
  const outcome = new Promise<BuyOutcome>((resolve) => {
    waiter = (o) => {
      waiter = null;
      resolve(o);
    };
  });
  try {
    const result = await iap().requestPurchase({
      type: "subs",
      request: {
        apple: { sku: plan.sku, appAccountToken: accountToken, andDangerouslyFinishTransactionAutomatically: false },
        google: {
          skus: [plan.sku],
          obfuscatedAccountId: accountToken,
          subscriptionOffers: plan.offerToken ? [{ sku: plan.sku, offerToken: plan.offerToken }] : [],
        },
      },
    });
    // iOS answers null / [] for Ask to Buy: no purchase event follows until it's approved.
    const empty = result === null || (Array.isArray(result) && result.length === 0);
    if (empty && Platform.OS === "ios") setTimeout(() => waiter?.("pending"), 2000);
  } catch (err) {
    const code = String((err as { code?: unknown }).code ?? "");
    waiter?.(
      code === "user-cancelled"
        ? "cancelled"
        : code === "deferred-payment"
          ? "pending"
          : code === "already-owned"
            ? "owned"
            : "failed",
    );
  }
  const timer = setTimeout(() => waiter?.("unconfirmed"), PURCHASE_EVENT_MS);
  const o = await outcome;
  clearTimeout(timer);
  return o;
}

/**
 * "Restore": asks the store for this store account's purchases (Apple may ask to sign in) and
 * sends each to the server. "restored" when Premium is on afterwards; "elsewhere" when the only
 * subscription found belongs to another FITR8 account; "none" otherwise. Throws when offline.
 */
export async function restorePurchases(): Promise<"restored" | "elsewhere" | "none"> {
  if (!(await connect())) return "none";
  const m = iap();
  if (Platform.OS === "ios") await m.restorePurchases().catch(() => undefined);
  const purchases = ((await m.getAvailablePurchases({ onlyIncludeActiveItemsIOS: true })) ?? []).filter(isOurs);
  let elsewhere = false;
  for (const p of purchases) {
    const r = await send(p);
    if (r.kind === "ok" && r.dto.billing.plan === "PRO") return "restored";
    if (r.kind === "elsewhere") elsewhere = true;
    if (r.kind === "unreachable") throw new Error("Couldn't reach FITR8. Check your connection and try again.");
  }
  return elsewhere ? "elsewhere" : "none";
}

// ── Managing ─────────────────────────────────────────────────────────────

/** Where people manage or cancel a store subscription on the web (fallback). */
export const manageSubscriptionUrl =
  Platform.OS === "ios"
    ? "https://apps.apple.com/account/subscriptions"
    : `https://play.google.com/store/account/subscriptions?sku=${GOOGLE_SKU}&package=com.fitr8.app`;

/** Opens this phone's store subscription page (the store's own screen where possible). */
export async function manageSubscription() {
  try {
    if (purchasesAvailable) {
      await iap().deepLinkToSubscriptions({ skuAndroid: GOOGLE_SKU, packageNameAndroid: "com.fitr8.app" });
      return;
    }
  } catch {
    // Fall back to the store's web page.
  }
  await Linking.openURL(manageSubscriptionUrl).catch(() => undefined);
}

/** The store that sells on this phone, as GET /api/billing names it. */
export const thisStore = Platform.OS === "ios" ? "APP_STORE" : "PLAY_STORE";
