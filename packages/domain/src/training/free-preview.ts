/**
 * The free plan's look at the Workout tab. Since 2026-12-05 (user: "lock for free user workout
 * everything") every workout is Premium: a free user sees their own plan for the current week as a
 * read-only preview, with each gym day listing only its first FREE_PREVIEW_EXERCISES exercises (the
 * rest are counted, not shown), and can't start or log any session. This replaces the 2026-11-28
 * "one free sample session a week". Premium sees and does everything.
 */

/** Exercises a free user sees per gym day. */
export const FREE_PREVIEW_EXERCISES = 2;

/**
 * A gym day's exercise list cut for the free plan: the first `FREE_PREVIEW_EXERCISES` and how many
 * more there are. `null` (no list) stays null.
 */
export function previewExercises<T>(list: readonly T[] | null): {
  shown: T[] | null;
  locked: number;
} {
  if (!list) return { shown: null, locked: 0 };
  return {
    shown: list.slice(0, FREE_PREVIEW_EXERCISES),
    locked: Math.max(0, list.length - FREE_PREVIEW_EXERCISES),
  };
}
