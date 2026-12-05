"use client";

import type { BillingDto, WebOfferDto, WebPeriod, WebSubscribeDto } from "@fitr8/contracts";
import { WEB_PRICES_PAISE, WEB_TRIAL_DAYS } from "@fitr8/domain/billing";
import { Check, Crown, Loader2, Lock, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { openLogin } from "@/components/login/login-dialog";
import { api, ApiError } from "@/lib/client/api";

const LIME = "#d4f54a";

const FEATURES = [
  "Photo, barcode and label scanning",
  "The AI coach that knows your day",
  "Workouts personalised to your goal",
  "Reports, insights and data export",
  "Unlimited reminders",
];

/** ₹ with Indian digit grouping: 199900 paise → "₹1,999". */
export const rupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: paise % 100 ? 2 : 0 })}`;

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

const per = (period: WebPeriod) => (period === "year" ? "/ year" : "/ month");

// ── Razorpay Checkout (https://checkout.razorpay.com/v1/checkout.js) ─────────

type CheckoutResult = {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
};
type RazorpayCtor = new (options: Record<string, unknown>) => {
  open: () => void;
  on: (event: string, cb: (e: { error?: { description?: string } }) => void) => void;
};

let checkoutScript: Promise<RazorpayCtor> | null = null;

/** Loads Checkout once; retried on the next click if the network failed. */
function loadCheckout(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  checkoutScript ??= new Promise<RazorpayCtor>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error("no Razorpay")));
    s.onerror = () => reject(new Error("Checkout didn't load"));
    document.head.appendChild(s);
  }).catch((err) => {
    checkoutScript = null;
    throw err;
  });
  return checkoutScript;
}

type Phase =
  | { kind: "idle" }
  | { kind: "starting"; period: WebPeriod }
  | { kind: "confirming" }
  | { kind: "done"; billing: BillingDto }
  | { kind: "error"; message: string };

/**
 * The /premium page body. Signed out: plans + "Log in to continue" (back here after Google).
 * Signed in: GET /api/billing/web → their Premium (status, renew/end date, cancel, payments) or
 * the plan picker → POST /web/subscribe → Razorpay Checkout → POST /web/verify (the API checks the
 * signature and re-reads Razorpay before Premium turns on).
 */
export function PremiumCheckout({ signedIn, name }: { signedIn: boolean; name: string | null }) {
  const [offer, setOffer] = useState<WebOfferDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [period, setPeriod] = useState<WebPeriod>("year");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = await api<WebOfferDto>("/api/billing/web", {
        signInPath: "/login?next=/premium",
      });
      setOffer(next);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : "Couldn't load your plan. Try again.");
    }
  }, []);

  // First load (state set only when the request answers, never during the effect itself).
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    api<WebOfferDto>("/api/billing/web", { signInPath: "/login?next=/premium" })
      .then((next) => live && setOffer(next))
      .catch(
        (err) =>
          live &&
          setLoadError(
            err instanceof ApiError ? err.message : "Couldn't load your plan. Try again.",
          ),
      );
    return () => {
      live = false;
    };
  }, [signedIn]);

  // Paid but the bank hasn't confirmed yet: ask the API to re-read Razorpay every few seconds (2 min).
  const waiting = phase.kind === "done" && phase.billing.plan !== "PRO";
  useEffect(() => {
    if (!waiting) return;
    let tries = 0;
    const id = window.setInterval(async () => {
      tries += 1;
      if (tries > 40) return window.clearInterval(id);
      const billing = await api<BillingDto>("/api/billing/refresh", { method: "POST" }).catch(
        () => null,
      );
      if (billing?.plan === "PRO") {
        window.clearInterval(id);
        setPhase({ kind: "done", billing });
        void load();
      }
    }, 3000);
    return () => window.clearInterval(id);
  }, [waiting, load]);

  async function start(chosen: WebPeriod) {
    if (!offer) return;
    setPhase({ kind: "starting", period: chosen });
    let sub: WebSubscribeDto;
    let Razorpay: RazorpayCtor;
    try {
      [sub, Razorpay] = await Promise.all([
        api<WebSubscribeDto>("/api/billing/web/subscribe", {
          method: "POST",
          json: { period: chosen },
        }),
        loadCheckout(),
      ]);
    } catch (err) {
      setPhase({
        kind: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Payment didn't open. Check your connection and try again.",
      });
      return;
    }
    const checkout = new Razorpay({
      key: sub.keyId,
      subscription_id: sub.subscriptionId,
      name: "FITR8",
      description: `FITR8 Premium · ${sub.period === "year" ? "Yearly" : "Monthly"}`,
      image: `${window.location.origin}/icon2.png`,
      prefill: { name: sub.prefill.name ?? undefined, email: sub.prefill.email ?? undefined },
      theme: { color: "#718B00" },
      modal: { ondismiss: () => setPhase({ kind: "idle" }), confirm_close: true },
      handler: async (res: CheckoutResult) => {
        setPhase({ kind: "confirming" });
        try {
          const billing = await api<BillingDto>("/api/billing/web/verify", {
            method: "POST",
            json: {
              subscriptionId: res.razorpay_subscription_id,
              paymentId: res.razorpay_payment_id,
              signature: res.razorpay_signature,
            },
          });
          setPhase({ kind: "done", billing });
          void load();
        } catch (err) {
          setPhase({
            kind: "error",
            message:
              err instanceof ApiError
                ? err.message
                : "We couldn't confirm the payment yet. If money was taken, Premium turns on within a few minutes.",
          });
          void load();
        }
      },
    });
    checkout.on("payment.failed", (e) =>
      setPhase({
        kind: "error",
        message: e.error?.description ?? "The payment didn't go through. Try again.",
      }),
    );
    checkout.open();
  }

  async function cancel() {
    setCancelling(true);
    try {
      await api<BillingDto>("/api/billing/web/cancel", { method: "POST" });
      setConfirmCancel(false);
      await load();
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : "Couldn't cancel. Try again.");
    } finally {
      setCancelling(false);
    }
  }

  // ── Views ──

  const header = (
    <div className="text-center">
      <p
        className="inline-flex items-center gap-2 text-[12px] font-semibold tracking-[0.2em]"
        style={{ color: LIME }}
      >
        <Crown className="size-3.5" aria-hidden /> FITR8 PREMIUM
      </p>
      <h1 className="mt-4 text-[36px] leading-[1.08] font-medium tracking-[-0.03em] text-balance sm:text-[56px]">
        Train and eat smarter, <span style={{ color: LIME }}>every day.</span>
      </h1>
      <p className="mx-auto mt-4 max-w-[34em] text-[16px] leading-relaxed text-pretty text-white/60 sm:text-[18px]">
        Pay here once and Premium unlocks in the FITR8 app on every phone you sign in to.
      </p>
    </div>
  );

  if (!signedIn) {
    return (
      <div className="mx-auto max-w-[920px]">
        {header}
        <PlanCards
          plans={(["month", "year"] as const).map((p) => ({
            period: p,
            amountPaise: WEB_PRICES_PAISE[p],
            trialDays: WEB_TRIAL_DAYS,
          }))}
          selected={period}
          onSelect={setPeriod}
        />
        <div className="mt-8 flex flex-col items-center gap-3">
          {/* The login popup; after Google/Apple it comes back here, signed in. */}
          <button
            type="button"
            onClick={() => openLogin("/premium")}
            className="inline-flex h-13 items-center gap-2 rounded-full bg-[#d4f54a] px-8 text-[16px] font-semibold text-black transition-[filter,transform] hover:brightness-95 active:scale-[0.98]"
          >
            Log in to continue
          </button>
          <p className="text-[13px] text-white/45">Use the same account as in the FITR8 app.</p>
        </div>
        <Fine />
      </div>
    );
  }

  if (loadError && !offer) {
    return (
      <div className="mx-auto max-w-[560px] text-center">
        {header}
        <p role="alert" className="mt-10 text-white/70">
          {loadError}
        </p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-5 inline-flex h-12 items-center rounded-full border border-white/15 px-6 font-semibold hover:border-white/40"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!offer) {
    return (
      <div className="mx-auto max-w-[920px]" aria-busy>
        {header}
        <div className="mt-12 grid gap-5 md:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="h-[300px] animate-pulse rounded-[28px] bg-white/[0.05]" />
          ))}
        </div>
      </div>
    );
  }

  if (phase.kind === "done") {
    return (
      <div className="mx-auto max-w-[560px] text-center">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-[#d4f54a] text-black">
          <Check className="size-8" strokeWidth={3} aria-hidden />
        </span>
        <h1 className="mt-6 text-[34px] leading-[1.1] font-medium tracking-[-0.03em] sm:text-[44px]">
          {phase.billing.plan === "PRO" ? "You're Premium." : "Payment received."}
        </h1>
        <p className="mt-4 text-[16px] leading-relaxed text-white/60">
          {phase.billing.plan === "PRO"
            ? "Open the FITR8 app: Premium is already on. If it isn't yet, pull down on Home to refresh."
            : "We're confirming it with the bank. Premium turns on within a few minutes; this page updates by itself."}
        </p>
        <button
          type="button"
          onClick={() => setPhase({ kind: "idle" })}
          className="mt-8 inline-flex h-12 items-center rounded-full border border-white/15 px-6 font-semibold hover:border-white/40"
        >
          See my plan
        </button>
      </div>
    );
  }

  const billing = offer.billing;
  const pro = billing.plan === "PRO";
  const busy = phase.kind === "starting" || phase.kind === "confirming";

  return (
    <div className="mx-auto max-w-[920px]">
      {header}
      {offer.team && (
        <p className="mx-auto mt-6 w-fit rounded-full border border-[#d4f54a]/30 bg-[#d4f54a]/10 px-4 py-1.5 text-[13px] font-medium text-[#d8f26a]">
          Team account: every plan is ₹1 (a real payment)
        </p>
      )}

      {pro || billing.webStatus === "due" ? (
        <CurrentPlan
          billing={billing}
          name={name}
          cancellable={offer.cancellable}
          confirmCancel={confirmCancel}
          cancelling={cancelling}
          onAskCancel={() => setConfirmCancel(true)}
          onKeep={() => setConfirmCancel(false)}
          onCancel={() => void cancel()}
        />
      ) : null}

      {!offer.enabled ? (
        <p className="mx-auto mt-10 max-w-[30em] rounded-[20px] border border-white/10 bg-white/[0.04] p-6 text-center text-white/70">
          Premium payments open very soon. Everything in the free plan works in the app today.
        </p>
      ) : !pro || !billing.willRenew ? (
        <>
          {pro && (
            <p className="mt-10 text-center text-[15px] text-white/60">
              Pick a plan to carry on after{" "}
              {billing.proUntil ? longDate(billing.proUntil) : "your Premium ends"}. Your first
              charge is on that day; nothing is charged today.
            </p>
          )}
          <PlanCards plans={offer.plans} selected={period} onSelect={setPeriod} disabled={busy} />
          <div className="mt-8 flex flex-col items-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void start(period)}
              className="inline-flex h-13 min-w-[260px] items-center justify-center gap-2 rounded-full bg-[#d4f54a] px-8 text-[16px] font-semibold text-black transition-[filter,transform] hover:brightness-95 active:scale-[0.98] disabled:opacity-60"
            >
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {phase.kind === "confirming"
                ? "Confirming your payment…"
                : ctaLabel(offer, period, pro)}
            </button>
            <p className="inline-flex items-center gap-1.5 text-[13px] text-white/45">
              <ShieldCheck className="size-4" aria-hidden /> Secure payment by Razorpay · UPI
              AutoPay, cards
            </p>
            {phase.kind === "error" && (
              <p role="alert" className="max-w-[30em] text-center text-[14px] text-[#ff8a7a]">
                {phase.message}
              </p>
            )}
          </div>
          <Fine offer={offer} period={period} />
        </>
      ) : null}

      {offer.payments.length > 0 && <Payments payments={offer.payments} />}
    </div>
  );
}

function ctaLabel(offer: WebOfferDto, period: WebPeriod, pro: boolean) {
  const plan = offer.plans.find((p) => p.period === period)!;
  if (pro) return `Continue with ${period === "year" ? "Yearly" : "Monthly"}`;
  if (plan.trialDays > 0) return `Start ${plan.trialDays} days free`;
  return `Pay ${rupees(plan.amountPaise)} and get Premium`;
}

function PlanCards({
  plans,
  selected,
  onSelect,
  disabled,
}: {
  plans: WebOfferDto["plans"];
  selected: WebPeriod;
  onSelect: (p: WebPeriod) => void;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Choose a plan" className="mt-12 grid gap-5 md:grid-cols-2">
      {plans.map((plan) => {
        const on = plan.period === selected;
        const yearly = plan.period === "year";
        return (
          <button
            key={plan.period}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onSelect(plan.period)}
            className={`relative flex flex-col overflow-hidden rounded-[28px] border p-7 text-left transition-colors duration-200 sm:p-8 ${
              on
                ? "border-[#d4f54a]/60 bg-[linear-gradient(160deg,#1e250a,#131510_55%,#0f0f0f)]"
                : "border-white/[0.08] bg-[#121212] hover:border-white/20"
            }`}
          >
            <span className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 text-[15px] font-medium text-white/80">
                <Crown className="size-4" style={{ color: LIME }} aria-hidden />
                {yearly ? "Yearly" : "Monthly"}
              </span>
              <span
                aria-hidden
                className={`grid size-6 place-items-center rounded-full border ${on ? "border-[#d4f54a] bg-[#d4f54a] text-black" : "border-white/25"}`}
              >
                {on && <Check className="size-3.5" strokeWidth={3} />}
              </span>
            </span>
            <span className="mt-6 flex items-baseline gap-1 text-[44px] leading-none font-medium tracking-[-0.03em]">
              {rupees(plan.amountPaise)}
              <span className="text-[16px] font-normal tracking-normal text-white/50">
                {per(plan.period)}
              </span>
            </span>
            <span className="mt-3 text-[14px] text-white/50">
              {plan.trialDays > 0 ? `${plan.trialDays} days free, then ` : ""}
              {yearly ? "billed once a year" : "billed every month"}
              {yearly && plan.amountPaise > 100
                ? ` · about ${rupees(Math.round(plan.amountPaise / 12 / 100) * 100)} a month`
                : ""}
            </span>
            {yearly && (
              <span className="mt-4 w-fit rounded-full bg-[#d4f54a] px-2.5 py-1 text-[12px] font-medium text-black">
                Best value
              </span>
            )}
            <span className="my-6 h-px bg-white/[0.08]" />
            <ul className="flex flex-col gap-3">
              {FEATURES.map((f) => (
                <li key={f} className="flex items-start gap-3 text-[15px] text-white/85">
                  <Check
                    className="mt-0.5 size-4 shrink-0"
                    style={{ color: LIME }}
                    strokeWidth={2.5}
                    aria-hidden
                  />
                  {f}
                </li>
              ))}
            </ul>
          </button>
        );
      })}
    </div>
  );
}

function CurrentPlan({
  billing,
  name,
  cancellable,
  confirmCancel,
  cancelling,
  onAskCancel,
  onKeep,
  onCancel,
}: {
  billing: BillingDto;
  name: string | null;
  cancellable: boolean;
  confirmCancel: boolean;
  cancelling: boolean;
  onAskCancel: () => void;
  onKeep: () => void;
  onCancel: () => void;
}) {
  const until = billing.proUntil ? longDate(billing.proUntil) : null;
  const plan =
    billing.period === "year" ? "Yearly" : billing.period === "month" ? "Monthly" : "Premium";
  const line =
    billing.webStatus === "trial"
      ? `Free trial. Your first payment is on ${until}; cancel before then and you pay nothing.`
      : billing.webStatus === "cancelling"
        ? `Premium until ${until}. It won't renew and you won't be charged again.`
        : billing.webStatus === "due"
          ? "Your last payment didn't go through, so Premium is paused. Razorpay will retry; or pay below to turn it back on now."
          : billing.lifetime
            ? "Premium, no end date."
            : `Renews on ${until}.`;
  const due = billing.webStatus === "due";
  return (
    <section
      aria-label="Your plan"
      className={`mx-auto mt-10 max-w-[640px] rounded-[28px] border p-7 sm:p-8 ${
        due
          ? "border-[#ff8a7a]/40 bg-[#1c1110]"
          : "border-[#d4f54a]/30 bg-[linear-gradient(160deg,#1e250a,#131510_60%)]"
      }`}
    >
      <p className="inline-flex items-center gap-2 text-[14px] font-medium text-white/70">
        {due ? (
          <Lock className="size-4" aria-hidden />
        ) : (
          <Crown className="size-4" style={{ color: LIME }} aria-hidden />
        )}
        {name ? `${name}'s plan` : "Your plan"}
      </p>
      <p className="mt-3 text-[28px] font-medium tracking-[-0.02em]">
        {due ? "Payment due" : `FITR8 Premium · ${plan}`}
      </p>
      <p className="mt-2 text-[15px] leading-relaxed text-white/65">{line}</p>
      {billing.store && billing.store !== "RAZORPAY" && !due && (
        <p className="mt-2 text-[13px] text-white/45">
          {billing.store === "APP_STORE" ? (
            <>
              Bought in the FITR8 app through the App Store, so manage or cancel it in your{" "}
              <a
                className="underline underline-offset-4 hover:text-white"
                href="https://apps.apple.com/account/subscriptions"
              >
                Apple subscriptions
              </a>
              .
            </>
          ) : billing.store === "PLAY_STORE" ? (
            <>
              Bought in the FITR8 app through Google Play, so manage or cancel it in your{" "}
              <a
                className="underline underline-offset-4 hover:text-white"
                href="https://play.google.com/store/account/subscriptions"
              >
                Google Play subscriptions
              </a>
              .
            </>
          ) : (
            "Not bought on this website, so it's managed where you got it."
          )}
        </p>
      )}
      {cancellable &&
        (confirmCancel ? (
          <div className="mt-6 rounded-[18px] border border-white/10 bg-black/40 p-5">
            <p className="text-[15px] text-white/80">
              Cancel Premium? You keep it until {until ?? "the end of this period"}, and nothing
              more is charged.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onCancel}
                disabled={cancelling}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-[14px] font-semibold text-black disabled:opacity-60"
              >
                {cancelling && <Loader2 className="size-4 animate-spin" aria-hidden />}
                Yes, cancel
              </button>
              <button
                type="button"
                onClick={onKeep}
                className="inline-flex h-11 items-center rounded-full border border-white/15 px-5 text-[14px] font-semibold hover:border-white/40"
              >
                Keep Premium
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={onAskCancel}
            className="mt-6 text-[14px] font-medium text-white/55 underline-offset-4 hover:text-white hover:underline"
          >
            Cancel subscription
          </button>
        ))}
    </section>
  );
}

function Payments({ payments }: { payments: WebOfferDto["payments"] }) {
  return (
    <section aria-label="Payments" className="mx-auto mt-12 max-w-[640px]">
      <h2 className="text-[15px] font-medium text-white/70">Payments</h2>
      <ul className="mt-3 divide-y divide-white/[0.06] rounded-[20px] border border-white/[0.08] bg-[#121212]">
        {payments.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-4 px-5 py-4 text-[14px]">
            <span className="text-white/80">
              {longDate(p.paidAt)}
              {p.period && (
                <span className="text-white/45">
                  {" "}
                  · {p.period === "year" ? "Yearly" : "Monthly"}
                </span>
              )}
            </span>
            <span className="font-medium tabular-nums">{rupees(p.amountPaise)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Renewal terms, said plainly before paying (CCPA dark-patterns rules: no subscription traps). */
function Fine({ offer, period }: { offer?: WebOfferDto; period?: WebPeriod }) {
  const plan = offer?.plans.find((p) => p.period === period);
  const price = plan
    ? `${rupees(plan.amountPaise)} ${per(plan.period)}`
    : "₹189 / month or ₹1,999 / year";
  const trial = plan ? plan.trialDays > 0 : true;
  return (
    <p className="mx-auto mt-8 max-w-[40em] text-center text-[13px] leading-relaxed text-white/40">
      {trial
        ? `${WEB_TRIAL_DAYS} days free, then ${price}, charged automatically through UPI AutoPay or your card. Razorpay makes a small refundable check when you set it up. `
        : `${price}, charged now and then automatically through UPI AutoPay or your card. `}
      Cancel anytime on this page and you won&apos;t be charged again; Premium stays until the end
      of what you paid for. If a payment fails, Premium pauses until it&apos;s paid. By continuing
      you agree to the{" "}
      <Link href="/terms" className="underline underline-offset-2 hover:text-white">
        Terms
      </Link>{" "}
      and{" "}
      <Link href="/privacy" className="underline underline-offset-2 hover:text-white">
        Privacy Policy
      </Link>
      .
    </p>
  );
}
