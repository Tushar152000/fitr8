import Image from "next/image";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { Rise } from "./rise";

/** The bright lime of this section (Figma "WHY FITR8"). */
const LIME = "#d4f54a";

/**
 * "Why FITR8" (new Figma, 2026-11-30), under the mission headline: a header on a soft panel, three
 * dark cards each with a cropped phone showing one moment of the app (snap a plate, a workout
 * logged, today's protein), and a wide AI coach card with two floating notes. The phones show real
 * dark-mode app screens (user request 2026-11-30).
 */
export function WhyFitr8() {
  return (
    <section
      aria-labelledby="why-heading"
      className="relative bg-black px-4 pt-20 pb-36 text-white sm:pt-28 sm:pb-48 lg:pt-20 lg:pb-32"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute bottom-[60px] left-1/2 h-[240px] w-[70%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(ellipse,rgba(113,139,0,0.14),transparent_70%)] blur-2xl"
      />
      <div className="relative mx-auto max-w-[1200px]">
        {/* The panel behind the header and the top of the cards. */}
        <div
          aria-hidden
          className="absolute inset-x-0 top-0 h-[300px] overflow-hidden rounded-[32px] border border-white/[0.06] bg-[#0c0c0c] sm:h-[340px]"
        >
          <Rings at="50% 120%" />
        </div>

        <Rise distance={60}>
          <div className="relative px-4 pt-14 text-center sm:px-8 sm:pt-16">
            <p className="text-[12px] font-semibold tracking-[0.2em]" style={{ color: LIME }}>
              WHY FITR8
            </p>
            <h2
              id="why-heading"
              className="mt-4 text-[34px] leading-[1.1] font-medium tracking-[-0.03em] text-balance sm:text-[48px]"
            >
              Staying on track just got <span style={{ color: LIME }}>easier.</span>
            </h2>
          </div>
        </Rise>

        <div className="relative mt-12 grid gap-5 px-3 sm:px-8 md:grid-cols-3">
          <Rise distance={90}>
            <Card>
              <CardTitle>
                Snap your plate;
                <br />
                we&rsquo;ll count the macros.
              </CardTitle>
              <MiniPhone
                className="mt-8 -mb-24"
                src="/landing/dark-meals.jpg"
                alt="FITR8 Meals in dark mode: eaten today, macros and Snap your dinner"
              />
            </Card>
          </Rise>
          <Rise distance={190}>
            <Card>
              <MiniPhone
                className="-mt-24 mb-8"
                cropTop
                src="/landing/dark-workout.jpg"
                alt="FITR8 Workout in dark mode: today's exercises with sets and weights"
              />
              <CardTitle>
                Every meal, every rep &mdash;
                <br />
                logged in seconds.
              </CardTitle>
            </Card>
          </Rise>
          <Rise distance={130}>
            <Card>
              <CardTitle>
                Hit your protein,
                <br />
                before dinner does.
              </CardTitle>
              <MiniPhone
                className="mt-8 -mb-24"
                src="/landing/dark-home.jpg"
                alt="FITR8 Home in dark mode: calories to go and protein progress"
              />
            </Card>
          </Rise>
        </div>

        <div className="relative mt-5 px-3 sm:px-8">
          <Rise distance={120}>
            <CoachCard />
          </Rise>
        </div>
      </div>
    </section>
  );
}

/** Faint concentric rings (the Figma backdrop texture), centred at `at`. */
function Rings({ at }: { at: string }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0"
      style={{
        backgroundImage: `repeating-radial-gradient(circle at ${at}, transparent 0 46px, rgba(255,255,255,0.045) 47px, transparent 48px)`,
        maskImage: "radial-gradient(ellipse at center, black 30%, transparent 80%)",
        WebkitMaskImage: "radial-gradient(ellipse at center, black 30%, transparent 80%)",
      }}
    />
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="group relative flex h-[400px] flex-col items-center overflow-hidden rounded-[28px] border border-white/[0.06] bg-[#161616] px-6 pt-10 transition-colors duration-300 hover:border-white/[0.12] sm:h-[420px]">
      <Rings at="50% 75%" />
      {children}
    </div>
  );
}

function CardTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="relative text-center text-[19px] leading-snug font-medium tracking-[-0.01em] text-white/95 sm:text-[21px]">
      {children}
    </h3>
  );
}

/**
 * A dark phone showing a real dark-mode app screen (`public/landing/dark-*.jpg`, captured from the
 * app at 1170 × 2532 with a demo account), cut off by its card: at the bottom, or at the top with
 * `cropTop` (then it shows the bottom of the screen). It lifts a little when the card is hovered.
 */
function MiniPhone({
  src,
  alt,
  className,
  cropTop,
}: {
  src: string;
  alt: string;
  className?: string;
  cropTop?: boolean;
}) {
  return (
    <div
      className={cn(
        "relative w-[220px] shrink-0 rounded-[38px] border-[5px] border-[#2b2b2d] bg-black shadow-[0_30px_60px_-20px_rgba(0,0,0,0.9)] transition-transform duration-500 ease-out",
        cropTop ? "group-hover:translate-y-1.5" : "group-hover:-translate-y-1.5",
        className,
      )}
    >
      <div className="relative flex h-[340px] flex-col overflow-hidden rounded-[33px]">
        {!cropTop && (
          // Status bar + dynamic island above the screen (the captures start below it).
          <div className="relative h-7 shrink-0 px-5 pt-2">
            <p className="text-[10px] font-semibold">9:41</p>
            <span
              aria-hidden
              className="absolute top-2 left-1/2 h-[18px] w-[64px] -translate-x-1/2 rounded-full bg-[#0b0b0b] ring-1 ring-white/5"
            />
          </div>
        )}
        <div className="relative min-h-0 flex-1">
          <Image
            src={src}
            alt={alt}
            fill
            sizes="220px"
            className={cn("object-cover", cropTop ? "object-bottom" : "object-top")}
          />
        </div>
      </div>
    </div>
  );
}

const COACH_CHIPS = ["Plans your meals", "Adjusts workouts", "Available 24/7"] as const;

function CoachCard() {
  return (
    <div className="group relative grid overflow-hidden rounded-[28px] border border-white/[0.06] bg-[#161616] transition-colors duration-300 hover:border-white/[0.12] lg:grid-cols-[1fr_1fr]">
      <Rings at="72% 60%" />
      <div className="relative px-7 py-12 sm:px-12 lg:py-16">
        <p className="text-[12px] font-semibold tracking-[0.2em]" style={{ color: LIME }}>
          AI COACH
        </p>
        <h3 className="mt-4 text-[32px] leading-[1.1] font-medium tracking-[-0.03em] sm:text-[42px]">
          A coach that knows
          <br />
          <span style={{ color: LIME }}>your whole day.</span>
        </h3>
        <p className="mt-5 max-w-[460px] text-[15px] leading-relaxed text-white/60">
          Ask anything &mdash; what to eat after a missed workout, how to hit protein on a veg day,
          or whether that second chai fits. Your coach reads your logs and answers in seconds.
        </p>
        <ul className="mt-7 flex flex-wrap gap-2">
          {COACH_CHIPS.map((c) => (
            <li
              key={c}
              className="rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-[13px] text-white/80"
            >
              {c}
            </li>
          ))}
        </ul>
      </div>

      <div className="relative flex min-h-[380px] justify-center lg:min-h-0">
        {/* Floating notes around the phone. */}
        <div className="absolute top-[52%] left-[4%] z-10 hidden items-center gap-2.5 rounded-2xl border border-white/10 bg-[#202020]/95 py-2.5 pr-4 pl-2.5 shadow-[0_20px_40px_-12px_rgba(0,0,0,0.9)] backdrop-blur sm:flex">
          <span
            className="grid size-8 place-items-center rounded-full text-black"
            style={{ background: LIME }}
          >
            <Check className="size-4" strokeWidth={3} aria-hidden />
          </span>
          <span>
            <span className="block text-[12px] font-semibold">Dinner plan updated</span>
            <span className="block text-[10px] text-white/50">Still on track for today</span>
          </span>
        </div>
        <div
          className="absolute top-[24%] right-[6%] z-10 hidden rounded-2xl px-3.5 py-2 text-black shadow-[0_20px_40px_-12px_rgba(0,0,0,0.9)] sm:block"
          style={{ background: LIME }}
        >
          <span className="block text-[10px] font-medium">Protein</span>
          <span className="block text-[20px] leading-tight font-semibold">118 g</span>
        </div>

        <MiniPhone
          className="mt-10 -mb-16"
          src="/landing/dark-coach.jpg"
          alt="FITR8 coach in dark mode: what it knows about your day and questions to ask"
        />
      </div>
    </div>
  );
}
