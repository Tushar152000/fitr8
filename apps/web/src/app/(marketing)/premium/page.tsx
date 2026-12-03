import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { currentUser } from "@/lib/server/api";
import { GlassNav } from "../_components/glass-nav";
import { SiteFooter } from "../_components/site-footer";
import { PremiumCheckout } from "./premium-checkout";

export const metadata: Metadata = pageMeta({
  title: "FITR8 Premium | FITR8",
  description:
    "Photo, barcode and label scanning, the AI coach, personalised workouts and reports. ₹189 a month or ₹1,999 a year, 30 days free.",
  path: "/premium",
});

/**
 * /premium (2026-12-02, user: "Razorpay on the website only; users log in, pay, and it shows in the
 * app"). The one place Premium is bought: every "Get Premium" on the site links here. Signed out:
 * the plans and "Log in to continue". Signed in: `PremiumCheckout` (plans with this account's
 * prices, Razorpay Checkout, their Premium, cancel, payments). Prices, the trial and the team's ₹1
 * all come from the API; nothing on this page can change what is charged or granted.
 */
export default async function PremiumPage() {
  const me = await currentUser();
  return (
    <>
      <GlassNav />
      <main className="relative isolate overflow-hidden px-4 pt-32 pb-24 sm:pt-40">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 left-1/2 -z-10 h-[460px] w-[90%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(ellipse,rgba(140,170,20,0.22),transparent_70%)] blur-2xl"
        />
        <PremiumCheckout signedIn={Boolean(me)} name={me?.name ?? null} />
      </main>
      <SiteFooter />
    </>
  );
}
