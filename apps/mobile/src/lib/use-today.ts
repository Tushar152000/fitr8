import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { localYmd } from "./meal-param";
import { queryClient } from "./query";

/**
 * The phone's local date ("YYYY-MM-DD"), live: it moves at local midnight and is re-checked when the
 * app returns to the foreground (a phone left open overnight, or asleep across midnight). Screens
 * that work out "today" from `new Date()` read it so they re-render on the new day (and React
 * Compiler doesn't keep yesterday's memoized days).
 *
 * The "today" queries (`["day"]`, `["water"]`, …) keep their undated keys (they're written with
 * setQueryData in many places); instead they're invalidated here when the date changes.
 */
let today = localYmd();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;

/** Queries whose answer is "today" on the server: refetched (when on screen) on the new day. */
const TODAY_KEYS: { queryKey: unknown[]; exact?: boolean }[] = [
  { queryKey: ["day"], exact: true },
  { queryKey: ["water"] },
  { queryKey: ["usuals"] },
  { queryKey: ["meal-suggestion", "today"] },
  { queryKey: ["workout"] },
  { queryKey: ["usage"] },
  { queryKey: ["progress"] },
  { queryKey: ["streak"] },
  { queryKey: ["billing"] },
  { queryKey: ["training", "week", "current"] },
  { queryKey: ["health", "summary"] },
];

function check() {
  const now = localYmd();
  if (now !== today) {
    today = now;
    for (const k of TODAY_KEYS) void queryClient.invalidateQueries(k);
    for (const l of listeners) l();
  }
  schedule();
}

function schedule() {
  if (timer) clearTimeout(timer);
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  // Capped so a long timer can't drift (or be dropped) while the phone sleeps; cheap either way.
  timer = setTimeout(check, Math.min(midnight.getTime() - now.getTime(), 15 * 60_000));
}

function start() {
  if (started) return;
  started = true;
  schedule();
  AppState.addEventListener("change", (s) => {
    if (s === "active") check();
  });
}

function subscribe(l: () => void) {
  start();
  listeners.add(l);
  return () => listeners.delete(l);
}

const read = () => today;

/** Today's local date, re-rendering at midnight. */
export function useToday(): string {
  return useSyncExternalStore(subscribe, read, read);
}

/** "YYYY-MM-DD" → a Date at local midday that day (for the `now` argument of meal-param helpers). */
export function dateOfYmd(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y!, m! - 1, d!, 12);
}
