"use client";

import { Plus } from "lucide-react";
import { useId, useState } from "react";
import { cn } from "@/lib/cn";
import { Drift, Rise } from "./rise";

// Only the first answer is written in Figma; the rest describe what the app does today and need
// product sign-off. 2026-11-28: "Is FITR8 free?" matches the real free plan (photo scans are
// Premium, not 3 a day); added the coach and Apple Health questions.
const FAQS = [
  {
    q: "What is FITR8?",
    a: "FITR8 is your all-in-one fitness companion that brings nutrition tracking, workout logging, and progress tracking together to help you stay consistent and work towards your fitness goals.",
  },
  {
    q: "How does FITR8 track my food?",
    a: "Snap a photo of your plate, type what you ate, scan a packaged food’s barcode, or photograph its nutrition label. FITR8 finds the foods and portions, you confirm them, and the calories and macros are logged against your daily targets.",
  },
  {
    q: "Can FITR8 help me improve my workouts?",
    a: "Yes. FITR8 builds a weekly plan of gym, running, yoga or walks from your goal, experience and equipment, and every gym session sets the target for your next one. On the free plan you see your plan for the week and can do one full session each week; Premium unlocks every session.",
  },
  {
    q: "What can the AI coach do?",
    a: "The coach knows your goal, meals, workouts and progress. Ask what to eat, how your protein is going, or how to adjust your training, and it can draft a meal for you to review and log. It gives general guidance, not medical advice. The coach is part of FITR8 Premium.",
  },
  {
    q: "Does FITR8 work with Apple Health?",
    a: "Yes. On iPhone you can connect Apple Health, and on Android Health Connect, to see your steps, sleep, heart rate and recovery in FITR8. FITR8 only reads this data, never writes to it, and never uses it for advertising.",
  },
  {
    q: "Is FITR8 suitable for beginners?",
    a: "Yes. You tell FITR8 your experience level when you set up, and your plan starts from there. It gives general fitness guidance, not medical advice.",
  },
  {
    q: "Is FITR8 free?",
    a: "Yes, you can start for free. Logging meals by typing, relogging your usual meals, water, streaks and your weekly workout preview (with one full session a week) are free. FITR8 Premium adds photo and barcode scanning, the AI coach and your full workout plan.",
  },
];

/**
 * FAQ (new Figma, 2026-11-30): black; a light-weight title with a rule running to the right, then
 * numbered rows (01, 02 …). One open at a time: the open row sits on a dark card with ×, the
 * others are divided by hairlines with +. Answers open with a smooth height animation.
 */
export function Faq() {
  const [open, setOpen] = useState(0);
  const base = useId();

  return (
    <section
      id="faq"
      className="relative scroll-mt-24 overflow-hidden bg-black py-20 text-white sm:py-28 lg:py-20"
    >
      {/* Depth: a giant outlined "FAQ" drifting slower than the page, and a soft olive light. */}
      <Drift speed={-0.35} className="pointer-events-none absolute inset-x-0 top-[8%] select-none">
        <p
          aria-hidden
          className="text-right text-[38vw] leading-none font-semibold tracking-[-0.06em] text-transparent [-webkit-text-stroke:1px_rgba(198,224,74,0.12)] lg:text-[420px]"
        >
          FAQ
        </p>
      </Drift>
      <Drift speed={0.2} className="pointer-events-none absolute top-1/3 -left-40">
        <div
          aria-hidden
          className="size-[460px] rounded-full bg-[radial-gradient(circle,rgba(113,139,0,0.22),transparent_70%)] blur-2xl"
        />
      </Drift>
      <div className="relative mx-auto max-w-[1100px] px-5 sm:px-8">
        <div className="flex items-center gap-6">
          {/* Wraps to two lines on phones instead of running off the edge (2026-12-02, user). */}
          <h2 className="min-w-0 text-[28px] leading-tight font-light tracking-[-0.02em] text-balance sm:text-[36px] lg:shrink-0 lg:text-[44px]">
            Frequently Asked Questions
          </h2>
          <Drift mode="draw" className="hidden flex-1 sm:block">
            <span aria-hidden className="block h-px bg-white/25" />
          </Drift>
        </div>

        <div className="mt-10 flex flex-col gap-1 sm:mt-14">
          {FAQS.map((f, i) => {
            const isOpen = open === i;
            const num = String(i + 1).padStart(2, "0");
            return (
              <Rise key={f.q} distance={50 + i * 22}>
                <div
                  className={cn(
                    "rounded-[14px] border-b transition-[background-color,border-color] duration-300",
                    isOpen
                      ? "border-transparent bg-[#1c1c1c]"
                      : "border-white/10 hover:bg-white/[0.03]",
                  )}
                >
                  <h3>
                    <button
                      type="button"
                      id={`${base}-q${i}`}
                      aria-expanded={isOpen}
                      aria-controls={`${base}-a${i}`}
                      onClick={() => setOpen(isOpen ? -1 : i)}
                      className="flex w-full items-center gap-5 px-5 py-6 text-left sm:px-6"
                    >
                      <span className="w-6 shrink-0 text-[15px] font-semibold tabular-nums">
                        {num}
                      </span>
                      <span
                        className={cn(
                          "flex-1 text-[16px] transition-colors sm:text-[17px]",
                          isOpen ? "font-semibold text-white" : "text-white/85",
                        )}
                      >
                        {f.q}
                      </span>
                      <Plus
                        aria-hidden
                        className={cn(
                          "size-[18px] shrink-0 transition-transform duration-300",
                          isOpen ? "rotate-45 text-white" : "text-white/70",
                        )}
                      />
                    </button>
                  </h3>
                  <div
                    id={`${base}-a${i}`}
                    role="region"
                    aria-labelledby={`${base}-q${i}`}
                    className={cn(
                      "grid transition-[grid-template-rows] duration-300 ease-out",
                      isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                    )}
                  >
                    <div className="overflow-hidden">
                      <p className="max-w-[44em] pr-6 pb-6 pl-[64px] text-[15px] leading-relaxed text-white/70 sm:pl-[68px]">
                        {f.a}
                      </p>
                    </div>
                  </div>
                </div>
              </Rise>
            );
          })}
        </div>
      </div>
    </section>
  );
}
