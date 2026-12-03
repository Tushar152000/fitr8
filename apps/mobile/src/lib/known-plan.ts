/**
 * The plan from the last /api/me (set on sign-in and every app load, cleared on sign-out). Only a
 * fallback for `lockedNow` when GET /api/billing can't be read (flaky network), so a Premium member
 * isn't shown "this is part of Premium". The server still decides every request (402).
 */
let known: "FREE" | "PRO" | null = null;

export const setKnownPlan = (plan: "FREE" | "PRO" | null) => {
  known = plan;
};

export const knownPlan = () => known;
