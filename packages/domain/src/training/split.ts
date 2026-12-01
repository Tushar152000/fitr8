import type { Slot } from "./types.js";
import type { StrengthTemplate } from "./week.js";

export interface DayTemplate {
  name: string;
  /** Ordered slots; the first is the main lift, the second a secondary compound. */
  slots: Slot[];
  /** Added only for longer sessions (60+ min). */
  extras: Slot[];
  /** Which option to take in each slot: A days 0, B days 1 (falls back to 0). */
  variant: number;
}

const FULL_A: DayTemplate = {
  name: "Full body",
  slots: ["squat", "horizontal_push", "horizontal_pull", "hinge", "vertical_push", "core"],
  extras: ["vertical_pull", "single_leg"],
  variant: 0,
};
const UPPER: Omit<DayTemplate, "name" | "variant"> = {
  slots: [
    "horizontal_push",
    "horizontal_pull",
    "vertical_push",
    "vertical_pull",
    "lateral_delt",
    "arms",
  ],
  extras: ["rear_delt", "core"],
};
const LOWER: Omit<DayTemplate, "name" | "variant"> = {
  slots: ["squat", "hinge", "single_leg", "leg_curl", "calves", "core"],
  extras: ["hinge", "core"],
};
const PUSH: Omit<DayTemplate, "name" | "variant"> = {
  slots: ["horizontal_push", "incline_push", "vertical_push", "lateral_delt", "triceps"],
  extras: ["core", "triceps"],
};
const PULL: Omit<DayTemplate, "name" | "variant"> = {
  slots: ["vertical_pull", "horizontal_pull", "rear_delt", "biceps", "biceps"],
  extras: ["core", "hinge"],
};
const LEGS: Omit<DayTemplate, "name" | "variant"> = {
  slots: ["squat", "hinge", "single_leg", "leg_curl", "calves", "core"],
  extras: ["hinge", "core"],
};

/** Training weekdays (0 = Monday) for 2–6 days a week. */
const WEEKDAYS: Record<number, number[]> = {
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  5: [0, 1, 2, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
};

export interface Split {
  name: string;
  weekdays: number[];
  days: DayTemplate[];
}

/** Spec §3: 2–3 days full body, 4 upper/lower ×2, 5–6 push/pull/legs. */
export function splitFor(daysPerWeek: number, forceFullBody = false): Split {
  const n = Math.min(6, Math.max(2, Math.round(daysPerWeek)));
  // Day names say what the session trains, no "A/B" (2026-12-01, user); `variant` still varies
  // the exercises between the first and second day of a kind.
  const fullB = { ...FULL_A, variant: 1 };
  if (forceFullBody || n <= 3) {
    const days = Array.from({ length: n }, (_, i) => (i % 2 === 0 ? FULL_A : fullB));
    return { name: "Full body", weekdays: WEEKDAYS[n], days };
  }
  if (n === 4) {
    return {
      name: "Upper / lower",
      weekdays: WEEKDAYS[4],
      days: [
        { ...UPPER, name: "Upper body", variant: 0 },
        { ...LOWER, name: "Legs", variant: 0 },
        { ...UPPER, name: "Upper body", variant: 1 },
        { ...LOWER, name: "Legs", variant: 1 },
      ],
    };
  }
  const ppl = [
    { ...PUSH, name: "Push", variant: 0 },
    { ...PULL, name: "Pull", variant: 0 },
    { ...LEGS, name: "Legs", variant: 0 },
    { ...PUSH, name: "Push", variant: 1 },
    { ...PULL, name: "Pull", variant: 1 },
    { ...LEGS, name: "Legs", variant: 1 },
  ];
  return { name: "Push / pull / legs", weekdays: WEEKDAYS[n], days: ppl.slice(0, n) };
}

/** The strength days a training week can ask for (week.ts `StrengthTemplate`). */
export const STRENGTH_TEMPLATES: Record<StrengthTemplate, DayTemplate> = {
  push_a: { ...PUSH, name: "Push", variant: 0 },
  push_b: { ...PUSH, name: "Push", variant: 1 },
  pull_a: { ...PULL, name: "Pull", variant: 0 },
  pull_b: { ...PULL, name: "Pull", variant: 1 },
  legs_a: { ...LEGS, name: "Legs", variant: 0 },
  legs_b: { ...LEGS, name: "Legs", variant: 1 },
  // Weeks planned before push/pull/legs (2026-12-01) keep these.
  upper_a: { ...UPPER, name: "Upper body", variant: 0 },
  upper_b: { ...UPPER, name: "Upper body", variant: 1 },
  lower_a: { ...LOWER, name: "Legs", variant: 0 },
  lower_b: { ...LOWER, name: "Legs", variant: 1 },
  full_a: { ...FULL_A, name: "Full body", variant: 0 },
  full_b: { ...FULL_A, name: "Full body", variant: 1 },
};

/**
 * A split from a training week's strength days (weekday 0 = Monday), so gym sessions sit on the
 * same days as the Workout tab's week.
 */
export function splitFromSchedule(
  schedule: { weekday: number; template: StrengthTemplate }[],
): Split {
  const days = [...schedule].sort((a, b) => a.weekday - b.weekday);
  return {
    name: "Your training week",
    weekdays: days.map((d) => d.weekday),
    days: days.map((d) => STRENGTH_TEMPLATES[d.template]),
  };
}

/** Spec §3: 30 min → 4 exercises, 45 → 6, 60 → 7, longer → 8. */
export function exercisesFor(sessionMinutes: number): number {
  if (sessionMinutes <= 30) return 4;
  if (sessionMinutes <= 45) return 6;
  if (sessionMinutes <= 60) return 7;
  return 8;
}

/** Spec §3 rest: main lifts 2–3 min, accessories 60–90 s. */
export const REST_SEC = { main: 150, secondary: 120, accessory: 75 } as const;
