import { ArrowRight, Check, Crown } from "lucide-react";
import Link from "next/link";
import { Rise } from "./rise";

const LIME = "#d4f54a";

/**
 * Free vs Premium on the dark landing (2026-12-01, user: "add the Premium section, same design,
 * very minimal"; then "three cards": Free, Premium Monthly, Premium Yearly; the Yearly card lists
 * what yearly changes, not the same features again). Prices from
 * docs/PREMIUM.md: ₹189 a month or ₹1,999 a year (about ₹167 a month). Struck-through references
 * (user request 2026-12-01): ₹199 on Monthly (the earlier planned price, decisions.md 2026-10-13) and
 * ₹2,400 on Yearly (user's reference); no "save ₹…" wording on the site; the app shows the store price for your country. No buy button: Premium is bought in
 * the phone app.
 * 2026-12-02: Premium is bought on the website (Razorpay): Monthly and Yearly link to /premium,
 * Free to /login; the app sells nothing.
 */
const FREE = [
  "Type meals, calories and macros",
  "Custom reminders, up to 3",
  "Water, weight and progress",
  "Apple Health and Health Connect",
];
const PREMIUM = [
  "Photo, barcode and label scanning",
  "The AI coach that knows your day",
  "Workouts personalised to your goal",
  "Reports, insights and data export",
];
/** Yearly has the same features; its card lists what's different about paying yearly. */
const YEARLY = [
  "Every Premium feature, same as Monthly",
  "One payment, covered for 12 months",
  "Costs less than paying monthly",
  "30-day free trial first",
];

type PlanProps = {
  name: string;
  price: string;
  /** A struck-through reference price shown before `price` (user request 2026-12-01). */
  was?: string;
  per?: string;
  note: string;
  lead: string;
  items: string[];
  tag?: string;
  tone?: "plain" | "premium" | "best";
  /** The card's button. */
  cta: { href: string; label: string };
};

export function Premium() {
  return (
    <section
      id="premium"
      aria-labelledby="premium-heading"
      className="relative scroll-mt-28 bg-black px-4 py-20 text-white sm:py-28 lg:py-24"
    >
      <div className="relative mx-auto max-w-[1200px]">
        <Rise distance={60}>
          <div className="text-center">
            <p className="text-[12px] font-semibold tracking-[0.2em]" style={{ color: LIME }}>
              PREMIUM
            </p>
            <h2
              id="premium-heading"
              className="mt-4 text-[34px] leading-[1.1] font-medium tracking-[-0.03em] text-balance sm:text-[48px]"
            >
              Start free. Go further <span style={{ color: LIME }}>when you&apos;re ready.</span>
            </h2>
          </div>
        </Rise>

        <div className="mt-12 grid gap-5 md:grid-cols-3">
          <Rise distance={80}>
            <Plan
              name="Free"
              price="₹0"
              note="Forever"
              lead="Everything you need to start"
              items={FREE}
              cta={{ href: "/login", label: "Start free" }}
            />
          </Rise>
          <Rise distance={100}>
            <Plan
              tone="premium"
              name="Monthly"
              was="₹199"
              price="₹189"
              per="/ month"
              note="Billed monthly, cancel anytime"
              lead="Everything in Free, plus"
              items={PREMIUM}
              cta={{ href: "/premium", label: "Get Premium" }}
              tag="30 days free"
            />
          </Rise>
          <Rise distance={120}>
            <Plan
              tone="best"
              name="Yearly"
              was="₹2,400"
              price="₹1,999"
              per="/ year"
              note="About ₹167 a month, billed once a year"
              lead="All of Premium, billed yearly"
              items={YEARLY}
              cta={{ href: "/premium", label: "Get Premium" }}
              tag="Best value"
            />
          </Rise>
        </div>

        <Rise distance={60}>
          <p className="mt-8 text-center text-[14px] text-white/45">
            30-day free trial on Premium, then autopay. Cancel anytime.
          </p>
        </Rise>
      </div>
    </section>
  );
}

function Plan({ name, price, was, per, note, lead, items, tag, tone = "plain", cta }: PlanProps) {
  const lit = tone !== "plain";
  return (
    <div
      className={`relative flex h-full flex-col overflow-hidden rounded-[28px] border p-7 transition-colors duration-300 sm:p-8 ${
        tone === "best"
          ? "border-[#d4f54a]/35 bg-[linear-gradient(160deg,#1e250a,#131510_55%,#0f0f0f)] hover:border-[#d4f54a]/55"
          : tone === "premium"
            ? "border-[#d4f54a]/15 bg-[linear-gradient(160deg,#171a0d,#121212_55%)] hover:border-[#d4f54a]/30"
            : "border-white/[0.06] bg-[#121212] hover:border-white/[0.12]"
      }`}
    >
      {tone === "best" && (
        <span
          aria-hidden
          className="pointer-events-none absolute -top-24 -right-16 size-64 rounded-full bg-[radial-gradient(circle,rgba(212,245,74,0.18),transparent_70%)] blur-2xl"
        />
      )}
      <div className="relative flex min-h-7 items-center justify-between gap-3">
        <p className="inline-flex items-center gap-2 text-[15px] font-medium text-white/80">
          {lit && <Crown className="size-4" style={{ color: LIME }} aria-hidden />}
          {name}
        </p>
        {tag && (
          <span
            className={`rounded-full px-2.5 py-1 text-[12px] font-medium ${
              tone === "best"
                ? "bg-[#d4f54a] text-black"
                : "border border-[#d4f54a]/25 bg-[#d4f54a]/10 text-[#d8f26a]"
            }`}
          >
            {tag}
          </span>
        )}
      </div>
      {/* Price, period and the struck-through reference on one line, sharing a baseline (user
          request 2026-12-01). Own lime strike line through the middle of the digits (the font's
          line-through sat low and read as an underline). */}
      <p className="relative mt-6 flex flex-wrap items-baseline gap-x-1 text-[44px] leading-none font-medium tracking-[-0.03em]">
        {price}
        {per && (
          <span className="text-[16px] font-normal tracking-normal text-white/50">{per}</span>
        )}
        {was && (
          <s className="relative ml-3 inline-block text-[18px] leading-none font-medium tracking-normal text-white/90 no-underline">
            <span className="sr-only">Was </span>
            {was}
            <span
              aria-hidden
              className="absolute inset-x-[-2px] top-[58%] h-[2px] -translate-y-1/2 rounded-full bg-[#d4f54a]"
            />
          </s>
        )}
      </p>
      <p className="relative mt-3 text-[14px] text-white/45">{note}</p>
      <div className="relative my-7 h-px bg-white/[0.08]" />
      <p
        className={`relative text-[14px] ${
          lit ? "font-semibold text-[#d8f26a]" : "font-medium text-white/55"
        }`}
      >
        {lead}
      </p>
      <ul className="relative mt-4 flex flex-col gap-3">
        {items.map((t) => (
          <li key={t} className="flex items-start gap-3 text-[15px] text-white/85">
            <Check
              className="mt-0.5 size-4 shrink-0"
              style={{ color: lit ? LIME : "rgba(255,255,255,0.45)" }}
              strokeWidth={2.5}
              aria-hidden
            />
            {t}
          </li>
        ))}
      </ul>
      <div className="relative mt-auto pt-8">
        <Link
          href={cta.href}
          className={`inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold transition-[filter,transform,border-color] active:scale-[0.98] ${
            lit
              ? "bg-[#d4f54a] text-black hover:brightness-95"
              : "border border-white/15 text-white hover:border-white/40"
          }`}
        >
          {cta.label}
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
