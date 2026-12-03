import { Injectable } from "@nestjs/common";
import { nextLocalMidnight } from "@fitr8/domain/dates";
import { PrismaService } from "../../infra/prisma/prisma.service.js";

/** Daily allowances kept in `usage_windows`. */
export type UsageKind = "scan" | "coach" | "meal_text" | "reminder_parse";

export interface UsageWindow {
  /** Used in the current window (0 when no window is open). */
  count: number;
  /** When the current window resets (the next local midnight when none is open). */
  resetsAt: Date;
}

/** No limit: a charge that must always land (see `charge`). */
const NO_LIMIT = 2_147_483_647;

/**
 * Per-user daily AI allowances (photo/label scans, coach messages, typed meals, reminder parsing).
 *
 * A window opens on first use and resets at the user's next local midnight as computed *when it
 * opened*, so a later timezone change can't reset it, and deleting chats or meals can't either (the
 * count isn't derived from other rows). `reserve` is one SQL statement: parallel requests at the
 * limit can't both pass. Reserve before the AI call; `refund` when the use doesn't count.
 */
@Injectable()
export class UsageWindowsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Takes one use. Returns the window after it, or null when `limit` uses are already taken in the
   * current window. `limit` must be at least 1 (callers turn a zero limit into 402 first).
   */
  async reserve(
    userId: string,
    kind: UsageKind,
    limit: number,
    timezone: string,
    now = new Date(),
  ): Promise<UsageWindow | null> {
    const at = now.toISOString();
    const opens = nextLocalMidnight(timezone, now).toISOString();
    // TIMESTAMP(3) columns hold UTC; ISO strings are cast explicitly so no driver timezone applies.
    const rows = await this.prisma.$queryRaw<{ count: number; resetsAt: Date }[]>`
      INSERT INTO "usage_windows" ("userId", "kind", "count", "resetsAt")
      VALUES (${userId}, ${kind}, 1, (${opens}::timestamptz AT TIME ZONE 'UTC'))
      ON CONFLICT ("userId", "kind") DO UPDATE SET
        "count" = CASE WHEN "usage_windows"."resetsAt" <= (${at}::timestamptz AT TIME ZONE 'UTC')
          THEN 1 ELSE "usage_windows"."count" + 1 END,
        "resetsAt" = CASE WHEN "usage_windows"."resetsAt" <= (${at}::timestamptz AT TIME ZONE 'UTC')
          THEN EXCLUDED."resetsAt" ELSE "usage_windows"."resetsAt" END
      WHERE "usage_windows"."resetsAt" <= (${at}::timestamptz AT TIME ZONE 'UTC')
         OR "usage_windows"."count" < ${limit}
      RETURNING "count", ("resetsAt" AT TIME ZONE 'UTC') AS "resetsAt"`;
    const row = rows[0];
    return row ? { count: Number(row.count), resetsAt: new Date(row.resetsAt) } : null;
  }

  /** Takes one use whatever the limit (a use that must count after an earlier refund). */
  async charge(userId: string, kind: UsageKind, timezone: string, now = new Date()) {
    return this.reserve(userId, kind, NO_LIMIT, timezone, now);
  }

  /** Gives one use back in the current window (never below 0; a window that has reset is left alone). */
  async refund(userId: string, kind: UsageKind, now = new Date()) {
    await this.prisma.usageWindow.updateMany({
      where: { userId, kind, count: { gt: 0 }, resetsAt: { gt: now } },
      data: { count: { decrement: 1 } },
    });
  }

  /** Uses taken in the current window, and when it resets. */
  async used(
    userId: string,
    kind: UsageKind,
    timezone: string,
    now = new Date(),
  ): Promise<UsageWindow> {
    const row = await this.prisma.usageWindow.findUnique({
      where: { userId_kind: { userId, kind } },
      select: { count: true, resetsAt: true },
    });
    return row && row.resetsAt > now
      ? { count: row.count, resetsAt: row.resetsAt }
      : { count: 0, resetsAt: nextLocalMidnight(timezone, now) };
  }
}
