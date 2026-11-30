/**
 * Home header's daily line (user request 2026-11-30): ten original, positive lines about tracking,
 * consistency and habit, one per local day
 * (the same all day, a different one tomorrow). `*word*` marks the one emphasised word, shown in
 * italics; the rest is upright and centred. Kept ≤ 42 characters so two small lines fit beside the
 * avatar on narrow phones.
 */
export const DAILY_QUOTES = [
  "Motivation starts it. *Habit* finishes it.",
  "Log it today. *Own* it tomorrow.",
  "What you *track*, you can transform.",
  "Every log is a *promise* kept to yourself.",
  "Streaks are built one *day* at a time.",
  "Consistency turns effort into *results*.",
  "One honest log beats a *perfect* plan.",
  "Track the days. Trust the *process*.",
  "Awareness first. *Progress* follows.",
  "Today's habit is tomorrow's *highlight*.",
] as const;

/** Today's line: stable for the local calendar day. */
export function dailyQuote(now = new Date()): string {
  const day = Math.floor(
    (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(now.getFullYear(), 0, 0)) / 86_400_000,
  );
  return DAILY_QUOTES[(day + now.getFullYear()) % DAILY_QUOTES.length]!;
}

/** "Don't wish for it. *Train* for it." → runs, `em` on the starred words. */
export function quoteRuns(quote: string): { text: string; em: boolean }[] {
  return quote
    .split(/(\*[^*]+\*)/)
    .filter(Boolean)
    .map((part) => (part.startsWith("*") ? { text: part.slice(1, -1), em: true } : { text: part, em: false }));
}
