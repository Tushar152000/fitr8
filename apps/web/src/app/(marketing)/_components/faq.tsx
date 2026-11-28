"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { cn } from "@/lib/cn";
import { CopyEmail } from "./copy-email";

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

/** Sticky title + "Still have questions?" card beside a one-open-at-a-time accordion. */
export function Faq() {
  const [open, setOpen] = useState(0);
  const base = useId();

  return (
    <section id="faq" className="scroll-mt-16 py-16 sm:py-28">
      <div className="mx-auto grid max-w-[1300px] items-start gap-8 px-4 sm:px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16 lg:px-10">
        <div className="flex flex-col gap-8 lg:sticky lg:top-[100px]">
          <div>
            <p className="mb-3 text-[13px] font-semibold tracking-[0.08em] text-fitr8 uppercase">
              FAQ
            </p>
            <h2 className="text-[34px] leading-[1.1] font-semibold tracking-[-0.025em] sm:text-[48px]">
              Frequently asked questions
            </h2>
          </div>
          <AskCard />
        </div>

        <div className="flex flex-col gap-3">
          {FAQS.map((f, i) => {
            const isOpen = open === i;
            return (
              <div
                key={f.q}
                className={cn(
                  "rounded-[20px] bg-white transition-shadow duration-200",
                  isOpen && "shadow-[inset_0_0_0_2px_var(--color-fitr8)]",
                )}
              >
                <h3>
                  <button
                    type="button"
                    id={`${base}-q${i}`}
                    aria-expanded={isOpen}
                    aria-controls={`${base}-a${i}`}
                    onClick={() => setOpen(isOpen ? -1 : i)}
                    className={cn(
                      "flex w-full items-center justify-between gap-4 px-6 py-[22px] text-left text-[19px] font-semibold tracking-[-0.01em]",
                      isOpen && "text-fitr8",
                    )}
                  >
                    {f.q}
                    <span
                      className={cn(
                        "grid size-[34px] shrink-0 place-items-center rounded-full transition-[transform,background-color] duration-200",
                        isOpen ? "rotate-180 bg-fitr8-lilac-soft" : "bg-fitr8-soft",
                      )}
                    >
                      <ChevronDown className="size-[18px]" aria-hidden />
                    </span>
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
                    <p className="max-w-[38em] px-6 pb-6 text-ink-2">{f.a}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function AskCard() {
  return (
    <div className="flex flex-col gap-3 rounded-[20px] bg-white p-6">
      <h3 className="text-[22px] font-semibold tracking-[-0.02em]">Still have questions?</h3>
      <p className="text-[15px] text-ink-2">
        Can’t find the answer you need? Email us and we’ll get back to you as soon as we can.
      </p>
      <CopyEmail />
    </div>
  );
}
