import type { BillingDto } from "@fitr8/contracts";
import { Platform } from "react-native";
import Purchases, { PACKAGE_TYPE, type CustomerInfo, type PurchasesPackage } from "react-native-purchases";
import { api } from "./api";
import { setKnownPlan } from "./known-plan";
import { billingQuery } from "./queries";
import { queryClient } from "./query";

/**
 * FITR8 Premium bought in the app through RevenueCat (App Store / Google Play; docs/PREMIUM.md,
 * back since 2026-12-05). The key comes from EXPO_PUBLIC_REVENUECAT_IOS_KEY / _ANDROID_KEY (public
 * SDK keys, not secrets). Without one (Expo Go, the web preview, a build without keys) nothing is
 * sold in the app and the Premium screen only offers "Check again".
 */
const KEY = Platform.select({
  ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY,
  android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY,
});

export const purchasesAvailable = Boolean(KEY) && Platform.OS !== "web";
let configured = false;

/** RevenueCat's entitlement for Premium (the API's REVENUECAT_ENTITLEMENT). */
const ENTITLEMENT = "pro";

const storeHasPremium = (info: CustomerInfo) => Boolean(info.entitlements.active[ENTITLEMENT]);

/**
 * The store says this account has Premium but the plan we hold says Free: the purchase is newer
 * than the server's copy (the webhook is late, the app was closed mid-purchase, a renewal, an "Ask
 * to Buy" or a pending Google Play payment that just went through). Ask the server to re-read the
 * store now, and if Premium is on, refetch everything gated by it. Never throws.
 */
export async function confirmStorePremium(): Promise<BillingDto | null> {
  const cached = queryClient.getQueryData<BillingDto>(billingQuery.queryKey);
  if (cached?.plan === "PRO") return cached;
  try {
    const now = await api<BillingDto>("/api/billing/refresh", { method: "POST" });
    queryClient.setQueryData(billingQuery.queryKey, now);
    if (now.plan === "PRO") {
      setKnownPlan("PRO");
      await queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "billing" });
    }
    return now;
  } catch {
    return null;
  }
}

/** After sign-in: purchases belong to this FITR8 user id, so the webhook knows who bought Pro. */
export async function identifyPurchaser(userId: string) {
  if (!purchasesAvailable) return;
  if (!configured) {
    Purchases.configure({ apiKey: KEY!, appUserID: userId });
    configured = true;
    // Purchases that finish outside our buy flow (renewals, Ask to Buy, pending payments).
    Purchases.addCustomerInfoUpdateListener((info) => {
      if (storeHasPremium(info)) void confirmStorePremium();
    });
  } else {
    await Purchases.logIn(userId);
  }
  // A purchase the server hasn't seen yet (the app was closed before it finished).
  if (storeHasPremium(await Purchases.getCustomerInfo())) await confirmStorePremium();
}

/** On sign-out, so the next person on this phone doesn't inherit the purchase. */
export async function forgetPurchaser() {
  if (!configured) return;
  await Purchases.logOut().catch(() => undefined); // throws when already anonymous
}

export type Period = "year" | "month";

export interface ProPlan {
  pkg: PurchasesPackage;
  period: Period;
  price: string;
  /** e.g. 7 when the store offers a 7-day free trial to this user. */
  trialDays: number | null;
}

/** The current offering's yearly and monthly packages, with store prices and trial. */
export async function proPlans(): Promise<ProPlan[]> {
  if (!configured) return [];
  const offering = (await Purchases.getOfferings()).current;
  if (!offering) return [];
  const plans: ProPlan[] = [];
  for (const pkg of offering.availablePackages) {
    const period =
      pkg.packageType === PACKAGE_TYPE.ANNUAL ? "year" : pkg.packageType === PACKAGE_TYPE.MONTHLY ? "month" : null;
    if (!period) continue;
    plans.push({ pkg, period, price: pkg.product.priceString, trialDays: trialDays(pkg) });
  }
  return plans.sort((a, b) => (a.period === b.period ? 0 : a.period === "year" ? -1 : 1));
}

function trialDays(pkg: PurchasesPackage): number | null {
  const toDays = (unit?: string, n?: number) =>
    n ? (unit === "WEEK" ? n * 7 : unit === "MONTH" ? n * 30 : unit === "DAY" ? n : null) : null;
  const intro = pkg.product.introPrice; // iOS
  if (intro && intro.price === 0) return toDays(intro.periodUnit, intro.periodNumberOfUnits);
  const free = pkg.product.defaultOption?.freePhase; // Android
  return free ? toDays(free.billingPeriod?.unit, free.billingPeriod?.value) : null;
}

/**
 * Buys a plan. "bought": the store charged (or started the trial); "cancelled": the person backed
 * out of the store sheet; "pending": the payment waits on someone else (Ask to Buy, a Google Play
 * cash or UPI payment still processing), so Premium turns on later through the listener above.
 * Anything else throws: nothing was charged.
 */
export async function buyPlan(plan: ProPlan): Promise<"bought" | "cancelled" | "pending"> {
  try {
    await Purchases.purchasePackage(plan.pkg);
    return "bought";
  } catch (err) {
    const e = err as { userCancelled?: boolean; code?: string };
    if (e.userCancelled) return "cancelled";
    if (e.code === Purchases.PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return "pending";
    throw new Error("The purchase didn't go through. You haven't been charged. Try again.");
  }
}

/** "Restore purchases": re-links this Apple / Google account's purchases to the signed-in user. */
export async function restorePurchases() {
  if (!configured) return;
  await Purchases.restorePurchases();
}

/** Where people manage or cancel a store subscription (this phone's store). */
export const manageSubscriptionUrl =
  Platform.OS === "ios"
    ? "https://apps.apple.com/account/subscriptions"
    : "https://play.google.com/store/account/subscriptions";

/** The store that sells on this phone, as GET /api/billing names it. */
export const thisStore = Platform.OS === "ios" ? "APP_STORE" : "PLAY_STORE";
