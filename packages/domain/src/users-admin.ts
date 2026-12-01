/**
 * The admin's Users section (/admin/users, 2026-11-28): active users and signups. It lists people
 * with their email, so only admins open it.
 */
import type { StaffRole } from "./staff.js";

export type UsersAdminAction =
  /** See the active-user numbers and the recently active list. */
  | "read"
  /** Reopen an account inside its 30-day deletion window, when the person emails support. */
  | "restore";

export function usersAdminCan(role: StaffRole, action: UsersAdminAction): boolean {
  switch (action) {
    case "read":
    case "restore":
      return role === "ADMIN";
  }
}

/** "Active" windows, in days: seen in the last 24 h, 7 days, 30 days. */
export const ACTIVE_WINDOWS = { day: 1, week: 7, month: 30 } as const;

const DAY_MS = 86_400_000;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Counts per UTC day for the last `days` days ending on `now`'s day, oldest first, with empty days
 * as 0 (the signup chart). Dates outside the range are ignored.
 */
export function dailyCounts(
  dates: readonly Date[],
  days: number,
  now: Date,
): { date: string; count: number }[] {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const out = Array.from({ length: days }, (_, i) => ({
    date: ymd(new Date(today - (days - 1 - i) * DAY_MS)),
    count: 0,
  }));
  const index = new Map(out.map((d, i) => [d.date, i]));
  for (const d of dates) {
    const i = index.get(ymd(d));
    if (i !== undefined) out[i]!.count += 1;
  }
  return out;
}
