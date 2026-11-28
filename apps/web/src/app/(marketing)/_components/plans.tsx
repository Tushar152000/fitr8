import { ArrowRight, Check, Crown } from "lucide-react";
import Link from "next/link";
import { ctaArrow, hardButton } from "./cta";
import { PillWord, SectionHead } from "./section-head";

/**
 * Free vs Premium (2026-11-28): what each plan includes, matching the app (docs/PREMIUM.md). Prices
 * are the list prices; the app shows the store price for your country.
 */
const FREE = [
  "Log meals by typing, relog your usuals",
  "Daily calorie and protein targets",
  "Water, weight and streaks",
  "Your weekly workout plan as a preview, with one full session a week",
  "Apple Health and Health Connect",
];
const PREMIUM = [
  "Everything in Free",
  "Snap a photo: every food and portion found",
  "Barcode and nutrition label scanning",
  "The AI coach that knows your day",
  "Your full workout plan, every session",
  "Unlimited reminders",
];

export function Plans() {
  return (
    <section aria-labelledby="plans-heading" className="py-16 sm:py-28">
      <div className="mx-auto max-w-[1300px] px-4 sm:px-6 lg:px-10">
        <SectionHead
          kicker="Plans"
          id="plans-heading"
          title={
            <>
              Start free. Go <PillWord>Premium</PillWord> when you&apos;re ready.
            </>
          }
          aside="Everything you need to start is free. Premium makes logging faster and adds your coach and full plan."
        />
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-6 rounded-[28px] bg-fitr8-soft p-7 sm:p-9">
            <div>
              <p className="text-[15px] font-semibold text-ink-2">Free</p>
              <p className="mt-1 text-[40px] leading-none font-semibold tracking-[-0.02em]">₹0</p>
              <p className="mt-2 text-[15px] text-ink-3">Forever</p>
            </div>
            <List items={FREE} />
            <Link href="/login" className={`${hardButton} mt-auto self-start bg-ink text-white`}>
              Start for free
              <ArrowRight className={ctaArrow} aria-hidden />
            </Link>
          </div>
          <div className="flex flex-col gap-6 rounded-[28px] bg-fitr8 p-7 text-white shadow-hard-lg sm:p-9">
            <div>
              <p className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-white/85">
                <Crown className="size-4" aria-hidden />
                Premium
              </p>
              <p className="mt-1 text-[40px] leading-none font-semibold tracking-[-0.02em]">
                ₹125<span className="text-[18px] font-medium text-white/80"> / month</span>
              </p>
              <p className="mt-2 text-[15px] text-white/80">
                ₹1,499 billed yearly, or ₹149 monthly
              </p>
            </div>
            <List items={PREMIUM} light />
            <p className="mt-auto text-[14px] text-white/75">
              Upgrade any time in the app. Cancel whenever you like.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function List({ items, light }: { items: string[]; light?: boolean }) {
  return (
    <ul className="flex flex-col gap-3">
      {items.map((t) => (
        <li key={t} className="flex items-start gap-3 text-[16px]">
          <span
            className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${light ? "bg-white text-fitr8" : "bg-fitr8 text-white"}`}
          >
            <Check className="size-3" strokeWidth={3} aria-hidden />
          </span>
          <span className={light ? "text-white" : "text-ink"}>{t}</span>
        </li>
      ))}
    </ul>
  );
}
