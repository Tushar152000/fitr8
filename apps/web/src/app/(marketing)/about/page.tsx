import type { Metadata } from "next";
import {
  ArrowRight,
  Bell,
  Dumbbell,
  HeartPulse,
  LineChart,
  Lock,
  Scale,
  Sparkles,
  Stethoscope,
  Utensils,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { pageMeta } from "@/lib/seo";
import { PillWord } from "../_components/section-head";
import { Rise } from "../_components/rise";
import { SiteFooter } from "../_components/site-footer";
import { GlassNav } from "../_components/glass-nav";

export const metadata: Metadata = pageMeta({
  title: "About us | FITR8",
  description:
    "FITR8 brings nutrition tracking, workout plans, an AI coach and progress tracking together in one app, built for how India eats and trains.",
  path: "/about",
});

const LIME = "#d4f54a";

/**
 * /about (expanded 2026-12-02, user: "fill the About section with more content, desktop and mobile
 * web"). Every claim restates what the app does today (support FAQ in
 * packages/db/prisma/data/support, docs/PREMIUM.md, the privacy policy): no invented numbers.
 */
const FEATURES = [
  {
    icon: Utensils,
    title: "Log meals your way",
    body: "Snap a photo, type what you ate in everyday words, or scan a barcode or nutrition label, then confirm.",
  },
  {
    icon: Dumbbell,
    title: "Train with a plan",
    body: "A weekly plan of gym, running, yoga or walks from your goal, experience and equipment. Each gym session sets the target for the next.",
  },
  {
    icon: Sparkles,
    title: "An AI coach that knows your day",
    body: "Ask what to eat, how your protein is going or how to adjust your training. It understands English, Hindi and Hinglish.",
  },
  {
    icon: Scale,
    title: "Targets that fit you",
    body: "Calories and macros from your height, weight, age, activity and pace, updated when your goal changes.",
  },
  {
    icon: Bell,
    title: "Water, weight and reminders",
    body: "Tap to log a glass, track your weigh-ins and set reminders in plain words so the habit sticks.",
  },
  {
    icon: HeartPulse,
    title: "Apple Health and Health Connect",
    body: "Bring in steps and other health data from your phone, so your day is in one place.",
  },
];

const INDIA = [
  "Roti",
  "Dal",
  "Paneer",
  "Katori portions",
  "Mixed thalis",
  "Hindi & Hinglish",
  "Prices in ₹",
];

const STEPS = [
  {
    title: "Tell us your goal",
    body: "Lose, gain or maintain weight, or recompose. Add your body, food and training details in a couple of minutes.",
  },
  {
    title: "Log your day",
    body: "Meals, water, workouts and weight, in seconds. Fix any portion with a tap before it's saved.",
  },
  {
    title: "Watch it come together",
    body: "Your plan, targets and coach work from what you actually log, so you always know the next step.",
  },
];

const VALUES = [
  {
    icon: Lock,
    title: "Your health data stays yours",
    body: "Health data is never sold and never used for ads. Export your data or delete your account whenever you like.",
  },
  {
    icon: Stethoscope,
    title: "Guidance, not medical advice",
    body: "FITR8 gives general fitness and nutrition guidance. For medical conditions, pregnancy or injuries, talk to a professional.",
  },
  {
    icon: LineChart,
    title: "Safe, honest targets",
    body: "Calorie targets never drop below a safe floor, and pace is kept realistic, because consistency beats crash diets.",
  },
  {
    icon: Wallet,
    title: "Free to start, for real",
    body: "Typing meals, targets, water, weight, reminders and one full workout a week are free. Premium adds scanning, the AI coach and every session of your plan.",
  },
];

/** /about: mission, what FITR8 does, built for India, how it works, what we stand for. */
export default function AboutPage() {
  return (
    <>
      <GlassNav />
      <main className="overflow-hidden">
        {/* Hero */}
        <section aria-labelledby="about-heading" className="relative pt-36 pb-16 sm:pt-44 sm:pb-20">
          {/* Olive light from the top, like the landing hero. */}
          <div
            aria-hidden
            className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[80%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(ellipse,rgba(140,170,20,0.35),transparent_70%)] blur-2xl"
          />
          <div className="relative mx-auto max-w-[1100px] px-5 sm:px-8">
            <p className="mb-3 text-[13px] font-semibold tracking-[0.08em] text-fitr8 uppercase">
              About us
            </p>
            <h1
              id="about-heading"
              className="max-w-[14em] text-[36px] leading-[1.2] font-medium tracking-[-0.03em] text-balance sm:text-[60px]"
            >
              Eat smarter, train better, <PillWord>see progress.</PillWord>
            </h1>
            <p className="mt-5 max-w-[36em] text-[17px] leading-relaxed text-ink-2 sm:text-[18px]">
              FITR8 is an all-in-one fitness companion. It brings nutrition tracking, workout plans,
              an AI coach and progress tracking together, so what you eat and how you train inform
              each other and staying consistent gets easier.
            </p>
          </div>
        </section>

        {/* Mission + story */}
        <section aria-labelledby="mission-heading" className="relative pb-16 sm:pb-24">
          <div className="mx-auto grid max-w-[1100px] gap-8 px-5 sm:px-8 lg:grid-cols-[1.1fr_1fr] lg:gap-14">
            <Rise distance={50}>
              <div className="relative h-full overflow-hidden rounded-[24px] border border-white/[0.06] bg-[linear-gradient(150deg,#1d2208,#0c0c0c_60%)] p-7 sm:p-10">
                <div
                  aria-hidden
                  className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-[radial-gradient(circle,rgba(194,224,74,0.22),transparent_70%)] blur-2xl"
                />
                <p
                  className="relative text-[12px] font-semibold tracking-[0.2em]"
                  style={{ color: LIME }}
                >
                  OUR MISSION
                </p>
                <h2
                  id="mission-heading"
                  className="relative mt-4 text-[28px] leading-[1.2] font-medium tracking-[-0.02em] text-balance sm:text-[38px]"
                >
                  Creating a future where eating well and training smart is{" "}
                  <span style={{ color: LIME }}>effortless.</span>
                </h2>
              </div>
            </Rise>
            <Rise distance={70}>
              <div className="flex h-full flex-col justify-center gap-4 text-[16px] leading-relaxed text-ink-2 sm:text-[17px]">
                <p>
                  Most of us juggle one app for calories, another for workouts and a notes app for
                  everything else, and most of them don&apos;t know what a katori of dal or two
                  rotis really is. So logging feels like work, and the habit fades.
                </p>
                <p>
                  We built FITR8 to fix that: one place where logging a meal takes seconds, your
                  workouts are planned from your goal, and a coach who knows your day helps you
                  decide what&apos;s next.
                </p>
                <p className="font-medium text-fitr8-ink">
                  Built by the FITR8 team in India, for the way India eats and trains.
                </p>
              </div>
            </Rise>
          </div>
        </section>

        {/* What FITR8 does */}
        <section aria-labelledby="features-heading" className="pb-16 sm:pb-24">
          <div className="mx-auto max-w-[1100px] px-5 sm:px-8">
            <Heading id="features-heading" eyebrow="WHAT FITR8 DOES">
              Everything for your fitness, <span style={{ color: LIME }}>in one app.</span>
            </Heading>
            <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, body }, i) => (
                <li key={title}>
                  <Rise distance={40 + (i % 3) * 20} className="h-full">
                    <div className="flex h-full flex-col gap-4 rounded-[20px] border border-white/[0.06] bg-surface p-6 transition-colors hover:border-white/15 sm:p-7">
                      <span className="grid size-12 place-items-center rounded-xl bg-fitr8 text-on-brand">
                        <Icon className="size-6" aria-hidden />
                      </span>
                      <div>
                        <h3 className="text-[19px] font-semibold tracking-[-0.01em]">{title}</h3>
                        <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{body}</p>
                      </div>
                    </div>
                  </Rise>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Built for India */}
        <section aria-labelledby="india-heading" className="pb-16 sm:pb-24">
          <div className="mx-auto max-w-[1100px] px-5 sm:px-8">
            <Rise distance={50}>
              <div className="flex flex-col gap-6 rounded-[24px] border border-white/[0.06] bg-surface p-7 sm:p-10 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
                <div className="max-w-[30em]">
                  <p className="text-[12px] font-semibold tracking-[0.2em]" style={{ color: LIME }}>
                    BUILT FOR INDIA
                  </p>
                  <h2
                    id="india-heading"
                    className="mt-3 text-[26px] leading-[1.2] font-medium tracking-[-0.02em] text-balance sm:text-[32px]"
                  >
                    It knows your food, your portions and your language.
                  </h2>
                  <p className="mt-3 text-[15px] leading-relaxed text-ink-2 sm:text-[16px]">
                    Photo scans work on mixed thalis, typed meals understand everyday words like
                    &ldquo;2 rotis, dal and a bowl of curd&rdquo;, and the coach replies in Hindi or
                    Hinglish if that&apos;s how you ask.
                  </p>
                </div>
                <ul className="flex flex-wrap gap-2 lg:max-w-[360px] lg:justify-end">
                  {INDIA.map((tag) => (
                    <li
                      key={tag}
                      className="rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-[14px] font-medium"
                    >
                      {tag}
                    </li>
                  ))}
                </ul>
              </div>
            </Rise>
          </div>
        </section>

        {/* How it works */}
        <section aria-labelledby="how-heading" className="pb-16 sm:pb-24">
          <div className="mx-auto max-w-[1100px] px-5 sm:px-8">
            <Heading id="how-heading" eyebrow="HOW IT WORKS">
              Three steps. <span style={{ color: LIME }}>Then it&apos;s a habit.</span>
            </Heading>
            <ol className="mt-10 grid gap-4 md:grid-cols-3">
              {STEPS.map(({ title, body }, i) => (
                <li key={title}>
                  <Rise distance={40 + i * 20} className="h-full">
                    <div className="relative flex h-full flex-col gap-3 rounded-[20px] border border-white/[0.06] bg-surface p-6 sm:p-7">
                      <span
                        className="text-[40px] leading-none font-semibold tracking-[-0.04em] tabular-nums"
                        style={{ color: LIME }}
                        aria-hidden
                      >
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <h3 className="text-[19px] font-semibold tracking-[-0.01em]">{title}</h3>
                      <p className="text-[15px] leading-relaxed text-ink-2">{body}</p>
                    </div>
                  </Rise>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* What we stand for */}
        <section aria-labelledby="values-heading" className="pb-16 sm:pb-24">
          <div className="mx-auto max-w-[1100px] px-5 sm:px-8">
            <Heading id="values-heading" eyebrow="WHAT WE STAND FOR">
              Honest by design.
            </Heading>
            <ul className="mt-10 grid gap-4 sm:grid-cols-2">
              {VALUES.map(({ icon: Icon, title, body }, i) => (
                <li key={title}>
                  <Rise distance={40 + (i % 2) * 20} className="h-full">
                    <div className="flex h-full gap-4 rounded-[20px] border border-white/[0.06] bg-surface p-6 sm:p-7">
                      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-fitr8 ring-1 ring-white/10">
                        <Icon className="size-5" aria-hidden />
                      </span>
                      <div>
                        <h3 className="text-[18px] font-semibold tracking-[-0.01em]">{title}</h3>
                        <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{body}</p>
                      </div>
                    </div>
                  </Rise>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Closing CTA */}
        <section className="pb-20 sm:pb-28">
          <div className="mx-auto max-w-[1100px] px-5 sm:px-8">
            <Rise distance={50}>
              <div className="flex flex-col gap-6 rounded-[24px] border border-white/[0.06] bg-[linear-gradient(120deg,#1d2208,#0c0c0c_70%)] p-7 sm:p-10 md:flex-row md:items-center md:justify-between">
                <div>
                  <h2 className="text-[24px] leading-tight font-medium tracking-[-0.02em] sm:text-[30px]">
                    Questions or feedback?
                  </h2>
                  <p className="mt-2 max-w-[32em] text-[15px] text-ink-2">
                    We read every message. Write to us, or see what&apos;s free and what Premium
                    adds.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Link
                    href="/contact"
                    className="group inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-fitr8 px-5 text-[15px] font-semibold text-on-brand transition-colors hover:bg-brand-hover"
                  >
                    Contact us
                    <ArrowRight
                      className="size-4 transition-transform duration-150 group-hover:translate-x-[3px]"
                      aria-hidden
                    />
                  </Link>
                  <Link
                    href="/#premium"
                    className="inline-flex h-11 shrink-0 items-center rounded-full border border-white/15 px-5 text-[15px] font-semibold transition-colors hover:border-white/40"
                  >
                    See plans
                  </Link>
                </div>
              </div>
            </Rise>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

function Heading({
  id,
  eyebrow,
  children,
}: {
  id: string;
  eyebrow: string;
  children: React.ReactNode;
}) {
  return (
    <Rise distance={40}>
      <p className="text-[12px] font-semibold tracking-[0.2em]" style={{ color: LIME }}>
        {eyebrow}
      </p>
      <h2
        id={id}
        className="mt-3 max-w-[18em] text-[28px] leading-[1.15] font-medium tracking-[-0.03em] text-balance sm:text-[40px]"
      >
        {children}
      </h2>
    </Rise>
  );
}
