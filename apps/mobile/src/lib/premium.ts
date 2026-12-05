import type { AnalyticsEvents, BillingDto, PremiumFeature, ProRequiredDetails } from "@fitr8/contracts";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useSyncExternalStore } from "react";
import { ApiError } from "./api";
import { billingQuery } from "./queries";
import { knownPlan } from "./known-plan";
import { queryClient } from "./query";

export type { PremiumFeature };

/**
 * FITR8 Premium gating in the app (docs/PREMIUM.md). The server decides (GET /api/billing limits);
 * the app only uses them to explain a Premium feature *before* a call that would fail, so a free user
 * taps it and sees what it does instead of an error.
 *
 * Premium is sold in the app through the App Store / Google Play (2026-12-05, `lib/purchases.ts`,
 * the Premium screen `app/pro.tsx`) and also on the website; whatever was bought unlocks the account
 * through the server entitlement. The app never mentions the website or its prices (App Store
 * 3.1.1 / 3.1.3 anti-steering, Google Play payments policy): store prices only, from the store.
 */

/** Is this feature outside the user's plan? `count` = how many they already have (reminders). */
export function isLocked(billing: BillingDto | undefined, feature: PremiumFeature, count = 0): boolean {
  if (!billing || billing.plan === "PRO") return false;
  const l = billing.limits;
  switch (feature) {
    case "photo_scan":
      return l.scans === 0;
    case "label_scan":
      return !l.labelScans;
    case "barcode":
      return !l.barcode;
    case "coach":
      return l.coach === 0;
    case "reminders":
      return count >= l.reminders;
    case "workouts":
      return !l.workouts;
    case "data_export":
      return !l.dataExport;
  }
}

/**
 * Fail-closed check right before a Premium action (a photo, a label, a barcode): uses the plan
 * already loaded, else fetches it; if the plan can't be read it counts as locked, so a free user
 * never gets a shot or an upload through while billing is still loading or offline (user
 * 2026-12-02: "snap is only allowed for Premium users"), unless /api/me already said Premium
 * (`known-plan.ts`). The server refuses it anyway (402).
 */
export async function lockedNow(feature: PremiumFeature, count = 0): Promise<boolean> {
  try {
    const billing = await queryClient.ensureQueryData(billingQuery);
    return billing.plan !== "PRO" && isLocked(billing, feature, count);
  } catch {
    // Billing unreadable: a member whose account said Premium at launch goes ahead (the server
    // still checks); anyone else counts as locked.
    return knownPlan() !== "PRO";
  }
}

/** The plan and a `locked(feature)` check for the signed-in user. */
export function usePremium() {
  const billing = useQuery(billingQuery);
  return {
    billing: billing.data,
    isPremium: billing.data?.plan === "PRO",
    locked: (feature: PremiumFeature, count?: number) => isLocked(billing.data, feature, count),
  };
}

/** Where the Premium screen was opened from (analytics `source` of `paywall_viewed`). */
export type PremiumSource = AnalyticsEvents["paywall_viewed"]["source"];
export type FeatureLabel = AnalyticsEvents["premium_locked_sheet_shown"]["feature"];

/** Premium feature → its short analytics label. */
export const FEATURE_LABEL: Record<PremiumFeature, FeatureLabel> = {
  photo_scan: "photo",
  barcode: "barcode",
  label_scan: "label",
  coach: "coach",
  reminders: "reminders",
  workouts: "workouts",
  data_export: "export",
};

/** Opens the informational Premium screen. A Premium user who lands there is sent straight back. */
export function openPremiumScreen(source: PremiumSource) {
  router.push({ pathname: "/pro", params: { source } });
}

/** The meal slot and day being logged, kept for the locked sheet's free path ("Type this meal instead"). */
export type LogContext = { meal?: string; date?: string };

type Locked = { feature: PremiumFeature; context: LogContext } | null;
let locked: Locked = null;
const lockedListeners = new Set<() => void>();
function setLocked(next: Locked) {
  locked = next;
  for (const l of lockedListeners) l();
}

/** The locked-feature sheet's state (rendered once, in the root layout). */
export function useLockedSheet() {
  const state = useSyncExternalStore(
    (l) => {
      lockedListeners.add(l);
      return () => lockedListeners.delete(l);
    },
    () => locked,
    () => locked,
  );
  return { state, close: () => setLocked(null) };
}

/**
 * A free user tapped a Premium feature. Food logging and the coach open the locked sheet (14b): an
 * example of what the feature does, that it's part of Premium, and the free alternative. Reminders,
 * workouts and data export open the informational Premium screen.
 */
export function openPremium(feature: PremiumFeature, context: LogContext = {}) {
  if (feature === "reminders") return openPremiumScreen("locked_reminders");
  if (feature === "workouts") return openPremiumScreen("workout_tab");
  if (feature === "data_export") return openPremiumScreen("locked_export");
  setLocked({ feature, context });
}

/** The feature of a 402 "pro_required" from the API, or null for any other error. */
export function premiumFeatureOf(err: unknown): PremiumFeature | null {
  if (!(err instanceof ApiError) || err.status !== 402) return null;
  const details = err.details as Partial<ProRequiredDetails> | undefined;
  return details?.reason === "pro_required" && details.feature ? details.feature : null;
}

/**
 * For catch blocks: a 402 from the API explains the Premium feature and returns true (show no error);
 * anything else returns false.
 */
export function handlePremiumError(err: unknown, context?: LogContext): boolean {
  const feature = premiumFeatureOf(err);
  if (!feature) return false;
  openPremium(feature, context);
  return true;
}

/**
 * Every workout is Premium (2026-12-05): a screen that runs a session (focus mode, the briefing)
 * swaps itself for the Premium screen when the plan says the Workout tab is locked. The server
 * refuses logging anyway (402); this keeps a free user from going through a session first.
 */
export function useWorkoutsGate(): boolean {
  const { locked } = usePremium();
  const gated = locked("workouts");
  useEffect(() => {
    if (gated) router.replace({ pathname: "/pro", params: { source: "workout_tab" } });
  }, [gated]);
  return gated;
}
