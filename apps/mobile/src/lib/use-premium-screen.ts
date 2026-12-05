import type { BillingDto } from "@fitr8/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { track } from "@/lib/analytics";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { money } from "@/lib/format";
import { setKnownPlan } from "@/lib/known-plan";
import type { PremiumSource } from "@/lib/premium";
import { buyPlan, proPlans, purchasesAvailable, restorePurchases, type Period } from "@/lib/purchases";
import { billingQuery } from "@/lib/queries";
import { showToast } from "@/lib/toast";

/** After the store charges, how long we wait for the server to see it (its webhook can lag). */
const CONFIRM_DELAYS_MS = [0, 1500, 3000, 5000];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * State and actions of the Premium screen (`app/pro.tsx`, docs/PREMIUM.md). In a build with store
 * billing (RevenueCat keys) it sells Premium through the App Store / Google Play (2026-12-05): the
 * store's plans and prices, yearly picked first, buy, restore. The server is the only source of
 * truth: after a purchase the screen asks it to re-read the store (POST /api/billing/refresh) and
 * unlocks only when it says Premium; a charge the server hasn't seen yet never shows an error that
 * would invite a second purchase. Without store billing (Expo Go, web preview) the screen only
 * explains Premium and offers "Check again". Premium bought anywhere unlocks the same account.
 */
export function usePremiumScreen(source: PremiumSource) {
  const queryClient = useQueryClient();
  const { refresh } = useAuth();
  const billing = useQuery(billingQuery);
  const plans = useQuery({
    queryKey: ["pro-plans"],
    queryFn: proPlans,
    enabled: purchasesAvailable,
    staleTime: 3_600_000,
  });
  const [picked, setPicked] = useState<Period>("year");
  const [busy, setBusy] = useState<"buy" | "restore" | "check" | null>(null);
  // A purchase the store took but the server hasn't confirmed yet: buying stays off (no double charge).
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const storeName = Platform.OS === "ios" ? "the App Store" : "Google Play";
  const monthly = plans.data?.find((p) => p.period === "month");
  const yearly = plans.data?.find((p) => p.period === "year");
  const plan = picked === "year" ? (yearly ?? monthly) : (monthly ?? yearly);
  const sells = purchasesAvailable && (plans.isPending || Boolean(plans.data?.length));
  const loadingPrices = purchasesAvailable && plans.isPending;
  const currency = (yearly ?? monthly)?.pkg.product.currencyCode ?? "INR";
  const perMonth = yearly ? money(yearly.pkg.product.price / 12, currency) : null;
  const perDayUnder = yearly ? money(Math.ceil(yearly.pkg.product.price / 365), currency) : null;
  const yearSaving = yearly && monthly ? monthly.pkg.product.price * 12 - yearly.pkg.product.price : 0;
  const saving = yearSaving > 0 ? money(yearSaving, currency) : null;
  const trialDays = plan?.trialDays ?? null;
  const planName = plan?.period === "year" ? "yearly" : "monthly";
  const chosenPrice = plan ? `${plan.price}/${plan.period}` : null;

  const viewed = useRef(false);
  useEffect(() => {
    if (viewed.current) return;
    viewed.current = true;
    track("paywall_viewed", { source });
  }, [source]);

  // Leave once: back where the user came from, else `fallback` (opened by a link or a reload, there
  // is no history and GO_BACK would be unhandled).
  const left = useRef(false);
  const leave = (fallback: "/today" | "/profile") => {
    if (left.current) return;
    left.current = true;
    if (router.canGoBack()) router.back();
    else router.replace(fallback);
  };
  const close = () => leave("/today");

  // Premium arrives on its own (a pending purchase going through via the listener in
  // lib/purchases.ts, a refetch, a stale link): close, welcoming a purchase made here.
  const premium = billing.data?.plan === "PRO";
  useEffect(() => {
    if (!premium || left.current) return;
    if (pending) showToast("Welcome to Premium");
    leave("/profile");
    // `leave` is guarded by a ref, so a later render never leaves twice; `pending` is read as of
    // the moment Premium arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [premium]);

  /** Premium is on: hold the fresh plan, refetch everything it gates, refresh /me. */
  async function unlocked(now: BillingDto) {
    queryClient.setQueryData(billingQuery.queryKey, now);
    setKnownPlan("PRO");
    await Promise.all([
      queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "billing" }),
      refresh(),
    ]).catch(() => undefined);
  }

  /** Asks the server to re-read the stores and the website, a few times; the plan it ends on. */
  async function confirm(delays = CONFIRM_DELAYS_MS): Promise<BillingDto | null> {
    let last: BillingDto | null = null;
    for (const ms of delays) {
      if (ms) await wait(ms);
      try {
        last = await api<BillingDto>("/api/billing/refresh", { method: "POST" });
        if (last.plan === "PRO") return last;
      } catch {
        // Keep trying: the store has charged, so never tell the user to pay again.
      }
    }
    return last;
  }

  async function buy() {
    if (!plan || busy || pending) return;
    setBusy("buy");
    setError(null);
    setNote(null);
    track("purchase_started", { plan: planName, source });
    try {
      const result = await buyPlan(plan);
      if (result === "cancelled") {
        track("purchase_cancelled", { plan: planName, source });
        return;
      }
      if (result === "pending") {
        setPending(true);
        setNote(`Your payment is waiting for approval in ${storeName}. Premium turns on as soon as it goes through.`);
        return;
      }
      track("purchase_succeeded", { plan: planName, source });
      const now = await confirm();
      if (now?.plan === "PRO") {
        showToast("Welcome to Premium");
        close();
        await unlocked(now);
        return;
      }
      // Charged, but the server hasn't seen it yet: no error, no second purchase.
      setPending(true);
      setNote("Payment received. Premium is turning on; this can take a minute.");
    } catch (err) {
      track("purchase_failed", {
        plan: planName,
        source,
        error_code: err instanceof Error && err.name ? err.name : "error",
      });
      setError(errorMessage(err, `The purchase didn't go through. You haven't been charged. Try again.`));
    } finally {
      setBusy(null);
    }
  }

  /** "Restore purchases" (store) and "Check again" (any Premium on the account) in one. */
  async function restore() {
    if (busy) return;
    setBusy("restore");
    setError(null);
    setNote(null);
    try {
      await restorePurchases();
      const now = await confirm([0]);
      if (now?.plan === "PRO") {
        showToast("Premium is on");
        close();
        await unlocked(now);
        return;
      }
      if (now) queryClient.setQueryData(billingQuery.queryKey, now);
      setNote(`No FITR8 Premium found for this account or this ${storeName} account.`);
    } catch (err) {
      setError(errorMessage(err, "Couldn't restore right now. Check your connection and try again."));
    } finally {
      setBusy(null);
    }
  }

  /** "Check again": re-reads the account's Premium (no store needed). */
  async function check() {
    if (busy) return;
    setBusy("check");
    setError(null);
    setNote(null);
    try {
      const now = await api<BillingDto>("/api/billing/refresh", { method: "POST" });
      if (now.plan === "PRO") {
        showToast("Premium is on");
        close();
        await unlocked(now);
        return;
      }
      queryClient.setQueryData(billingQuery.queryKey, now);
      setNote(
        pending ? "Still finishing your purchase. Check again in a moment." : "Your account is still on the free plan.",
      );
    } catch (err) {
      setError(errorMessage(err, "Couldn't check right now. Try again."));
    } finally {
      setBusy(null);
    }
  }

  function pick(period: Period) {
    if (busy || pending) return;
    setPicked(period);
    track("paywall_plan_selected", { plan: period === "year" ? "yearly" : "monthly" });
  }

  return {
    billing: billing.data,
    premium,
    sells,
    loadingPrices,
    hasYearly: Boolean(yearly),
    hasMonthly: Boolean(monthly),
    yearPrice: yearly?.price ?? null,
    monthPrice: monthly?.price ?? null,
    perMonth,
    perDayUnder,
    saving,
    trialDays,
    chosenPrice,
    picked: plan?.period ?? picked,
    storeName,
    busy,
    pending,
    note,
    error,
    close,
    buy,
    restore,
    check,
    pick,
  };
}

export type PremiumScreen = ReturnType<typeof usePremiumScreen>;
