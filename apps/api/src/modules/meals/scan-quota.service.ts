import { Injectable } from "@nestjs/common";
import type { PlanName } from "@fitr8/contracts";
import { localDate } from "@fitr8/domain/dates";
import { AppError } from "../../common/errors.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { BillingService } from "../billing/billing.service.js";
import { UsersService } from "../users/users.service.js";
import { proRequired } from "../billing/pro-required.js";
import { UsageWindowsService } from "../usage/usage-windows.service.js";

/** Typed meals are free; this only stops runaway use. Not shown to users. */
const TEXT_DAILY_CAP = 60;

function usageOf(used: number, limit: number, resetsAt: Date, plan: PlanName) {
  return {
    used,
    limit,
    left: Math.max(0, limit - used),
    resetsAt: resetsAt.toISOString(),
    plan,
  };
}

/**
 * Per-user AI quotas (design 9c), kept in `usage_windows` (UsageWindowsService): a window opens on
 * first use and resets at the user's next local midnight; limits by plan. A scan is reserved before
 * the AI call and given back when it doesn't count (not food, not a label, our failure).
 */
@Injectable()
export class ScanQuotaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly billing: BillingService,
    private readonly windows: UsageWindowsService,
  ) {}

  /**
   * GET /usage: photo scans used today, plus meals typed today and this month. One timezone
   * read, then the plan and every count in parallel.
   */
  async usage(userId: string) {
    const tz = await this.users.timezone(userId);
    const [{ plan, scans: limit }, window, typedMeals] = await Promise.all([
      this.billing.limits(userId),
      this.windows.used(userId, "scan", tz),
      this.typedMealsOn(userId, localDate(tz)),
    ]);
    return { ...usageOf(window.count, limit, window.resetsAt, plan), typedMeals };
  }

  /**
   * Photo scans used today. Only successful photo/label reads of real food count: typed meals,
   * "usuals", not-food results and our own failures never do (their scan is given back).
   */
  async scanUsage(userId: string, timezone?: string) {
    const tz = timezone ?? (await this.users.timezone(userId));
    const [{ plan, scans: limit }, window] = await Promise.all([
      this.billing.limits(userId),
      this.windows.used(userId, "scan", tz),
    ]);
    return usageOf(window.count, limit, window.resetsAt, plan);
  }

  /**
   * A check only (nothing is reserved), before an upload: 402 (Premium) when photo scans aren't in
   * the user's plan, or 429 with the usage in `details` (for the 9c sheet) when today's are used up.
   */
  async assertCanScanPhoto(userId: string) {
    const usage = await this.scanUsage(userId);
    if (usage.limit === 0) throw scanProRequired();
    if (usage.left <= 0) throw scansUsedUp(usage);
    return usage;
  }

  /**
   * Takes one photo scan before the AI runs (atomic: parallel requests can't pass the limit).
   * 402 without scans in the plan, 429 (usage in `details`) when today's are used up.
   */
  async reserveScan(userId: string, timezone?: string) {
    const [tz, { plan, scans: limit }] = await Promise.all([
      timezone ?? this.users.timezone(userId),
      this.billing.limits(userId),
    ]);
    if (limit === 0) throw scanProRequired();
    const window = await this.windows.reserve(userId, "scan", limit, tz);
    if (!window) {
      const used = await this.windows.used(userId, "scan", tz);
      throw scansUsedUp(usageOf(used.count, limit, used.resetsAt, plan));
    }
    return usageOf(window.count, limit, window.resetsAt, plan);
  }

  /** Gives a reserved scan back (the photo wasn't food or a label, or reading it failed). */
  refundScan(userId: string) {
    return this.windows.refund(userId, "scan");
  }

  /** Counts a scan that was given back earlier after all (a retried analysis that succeeded). */
  async chargeScan(userId: string, timezone?: string) {
    await this.windows.charge(userId, "scan", timezone ?? (await this.users.timezone(userId)));
  }

  /** Meals logged by typing today and this calendar month (the user's local dates). */
  async typedMeals(userId: string) {
    return this.typedMealsOn(userId, await this.users.today(userId));
  }

  /** Takes one typed-meal AI read (the runaway cap); 429 when today's are used up. */
  async reserveTypedMeal(userId: string, timezone?: string) {
    const tz = timezone ?? (await this.users.timezone(userId));
    if (!(await this.windows.reserve(userId, "meal_text", TEXT_DAILY_CAP, tz))) {
      throw new AppError(429, "That's a lot of typed meals for one day. Try again tomorrow.");
    }
  }

  private async typedMealsOn(userId: string, today: Date) {
    const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    const where = { userId, source: "TEXT" as const };
    const [todayCount, thisMonth] = await Promise.all([
      this.prisma.mealLog.count({ where: { ...where, date: today } }),
      this.prisma.mealLog.count({ where: { ...where, date: { gte: monthStart, lte: today } } }),
    ]);
    return { today: todayCount, thisMonth };
  }
}

const scanProRequired = () =>
  proRequired("photo_scan", "Scanning food with a photo is part of FITR8 Premium.");

const scansUsedUp = (usage: ReturnType<typeof usageOf>) =>
  new AppError(
    429,
    `You've used today's ${usage.limit} photo scans. They reset at midnight.`,
    usage,
  );

export type ScanUsage = Awaited<ReturnType<ScanQuotaService["scanUsage"]>>;
