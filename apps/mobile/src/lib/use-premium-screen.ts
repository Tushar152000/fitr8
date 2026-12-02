import type { BillingDto } from "@fitr8/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { PremiumSource } from "@/lib/premium";
import { billingQuery } from "@/lib/queries";
import { showToast } from "@/lib/toast";

/**
 * State and actions of the informational Premium screen (`app/pro.tsx`). The app sells nothing
 * (lib/premium.ts): the only action is "Check again", which asks the server to re-read the account's
 * Premium (POST /api/billing/refresh). If the account is Premium, the screen closes and every gated
 * feature unlocks from the fresh billing data.
 */
export function usePremiumScreen(source: PremiumSource) {
  const queryClient = useQueryClient();
  const { refresh } = useAuth();
  const billing = useQuery(billingQuery);
  const [checking, setChecking] = useState(false);
  const [note, setNote] = useState<string | null>(null);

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

  // Already Premium (a stale link, or the billing query refreshed while open): nothing to explain.
  const premium = billing.data?.plan === "PRO";
  useEffect(() => {
    if (premium) leave("/profile");
    // `leave` is guarded by a ref, so a later render never leaves twice.
  }, [premium]);

  async function check() {
    if (checking) return;
    setChecking(true);
    setNote(null);
    try {
      const now = await api<BillingDto>("/api/billing/refresh", { method: "POST" });
      if (now.plan === "PRO") {
        close();
        showToast("Premium is on");
        queryClient.setQueryData(billingQuery.queryKey, now);
        // Limits changed everywhere (scans, coach, reminders, the workout week): refetch what's on screen.
        await Promise.all([queryClient.invalidateQueries(), refresh()]).catch(() => undefined);
        return;
      }
      queryClient.setQueryData(billingQuery.queryKey, now);
      setNote("Your account is still on the free plan.");
    } catch (err) {
      setNote(errorMessage(err, "Couldn't check right now. Try again."));
    } finally {
      setChecking(false);
    }
  }

  return { billing: billing.data, premium, checking, note, close, check };
}
