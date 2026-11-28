import { Footprints, HeartPulse, Moon, Sparkles, Utensils } from "lucide-react";

/**
 * Small HTML mockups for the feature tabs that have no app screenshot yet (2026-11-28): the AI
 * coach and Apple Health / Health Connect. Illustrative numbers and copy only.
 */
export function CoachMock() {
  return (
    <div className="flex size-full flex-col justify-end gap-3 p-7 pt-16">
      <p className="ml-auto max-w-[78%] rounded-[20px] rounded-br-md bg-ink px-4 py-3 text-[15px] text-white">
        I&apos;m 40 g short on protein. What should I eat for dinner?
      </p>
      <div className="flex items-start gap-2.5">
        <span className="mt-1 grid size-8 shrink-0 place-items-center rounded-full bg-fitr8 text-white">
          <Sparkles className="size-4" aria-hidden />
        </span>
        <div className="flex max-w-[82%] flex-col gap-2.5">
          <p className="rounded-[20px] rounded-tl-md bg-white px-4 py-3 text-[15px] text-ink shadow-hard-sm">
            Paneer bhurji with 2 roti: about <b>520 kcal</b> and <b>32 g protein</b>. It fits what
            you have left today.
          </p>
          <div className="rounded-[20px] bg-white p-3.5 shadow-hard-sm">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-[12px] bg-fitr8-lilac-soft text-fitr8">
                <Utensils className="size-4" aria-hidden />
              </span>
              <span className="flex-1 text-[14px] font-semibold">Dinner · ready to review</span>
              <span className="text-[14px] font-semibold tabular-nums">520 kcal</span>
            </div>
            <span className="mt-3 block rounded-full bg-fitr8 py-2 text-center text-[14px] font-semibold text-white">
              Review &amp; log
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

const HEALTH = [
  { icon: Footprints, label: "Steps", value: "8,420", line: "of 10,000" },
  { icon: Moon, label: "Sleep", value: "7 h 22 m", line: "last night" },
  { icon: HeartPulse, label: "Resting HR", value: "61 bpm", line: "below your average" },
] as const;

export function HealthMock() {
  return (
    <div className="flex size-full flex-col justify-end gap-3 p-7 pt-16">
      <div className="flex items-center gap-4 rounded-[20px] bg-white p-4 shadow-hard-sm">
        <span className="relative grid size-20 place-items-center">
          <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden>
            <circle
              cx="18"
              cy="18"
              r="15.5"
              fill="none"
              stroke="var(--color-line)"
              strokeWidth="3.5"
            />
            <circle
              cx="18"
              cy="18"
              r="15.5"
              fill="none"
              stroke="var(--color-fitr8)"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray="76 100"
            />
          </svg>
          <span className="text-[22px] font-semibold tabular-nums">78</span>
        </span>
        <div>
          <p className="text-[13px] font-semibold text-ink-3 uppercase">Recovery</p>
          <p className="text-[18px] font-semibold text-fitr8">Ready to train</p>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {HEALTH.map(({ icon: Icon, label, value, line }) => (
          <div key={label} className="rounded-[18px] bg-white p-3.5 shadow-hard-sm">
            <Icon className="size-4 text-fitr8" aria-hidden />
            <p className="mt-2 text-[17px] font-semibold tabular-nums">{value}</p>
            <p className="text-[12px] text-ink-3">
              {label} · {line}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
