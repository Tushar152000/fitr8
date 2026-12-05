import { Injectable } from "@nestjs/common";
import type { AdminUserDetailDto, AdminUsersOverviewDto } from "@fitr8/contracts";
import { ACTIVE_WINDOWS, dailyCounts, usersAdminCan } from "@fitr8/domain/users-admin";
import { bestAccess } from "@fitr8/domain/billing";
import { AppError, notFound } from "../../common/errors.js";
import { UsersService } from "./users.service.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import type { StaffActor } from "../admin/staff.service.js";

const DAY_MS = 86_400_000;
const SERIES_DAYS = 14;
const RECENT = 25;

/**
 * The admin's Users section (docs/ADMIN.md, 2026-11-28): active users from sessions' last seen time
 * (refreshed at most once a day, auth.policy SESSION_TOUCH_INTERVAL_MS), signups from accounts'
 * creation time, onboarded profiles and current Premium entitlements. Read-only; ADMIN only
 * (`usersAdminCan`). Reads sessions, profiles and entitlements directly (counts only, no writes).
 */
@Injectable()
export class UsersAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
  ) {}

  async overview(actor: StaffActor, now = new Date()): Promise<AdminUsersOverviewDto> {
    if (!usersAdminCan(actor.role, "read"))
      throw new AppError(403, "Your role on the team can't do that");
    const ago = (days: number) => new Date(now.getTime() - days * DAY_MS);

    /** Distinct people with a session seen since `since` (optionally one client). */
    const activeSince = async (since: Date, client?: "WEB" | "MOBILE") =>
      (
        await this.prisma.session.findMany({
          where: { lastSeenAt: { gte: since }, ...(client ? { client } : {}) },
          distinct: ["userId"],
          select: { userId: true },
        })
      ).length;

    const [users, onboarded, premium, day, week, month, webWeek, appWeek] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.profile.count({ where: { onboardedAt: { not: null } } }),
      // People, not rows: someone can have Premium from the website and a store at once.
      this.prisma.entitlement
        .findMany({
          where: { OR: [{ lifetime: true }, { proUntil: { gt: now } }] },
          distinct: ["userId"],
          select: { userId: true },
        })
        .then((rows) => rows.length),
      activeSince(ago(ACTIVE_WINDOWS.day)),
      activeSince(ago(ACTIVE_WINDOWS.week)),
      activeSince(ago(ACTIVE_WINDOWS.month)),
      activeSince(ago(ACTIVE_WINDOWS.week), "WEB"),
      activeSince(ago(ACTIVE_WINDOWS.week), "MOBILE"),
    ]);

    const [signupDay, signupWeek, signupMonth, recentSignups, recentSessions] = await Promise.all([
      this.prisma.user.count({ where: { createdAt: { gte: ago(ACTIVE_WINDOWS.day) } } }),
      this.prisma.user.count({ where: { createdAt: { gte: ago(ACTIVE_WINDOWS.week) } } }),
      this.prisma.user.count({ where: { createdAt: { gte: ago(ACTIVE_WINDOWS.month) } } }),
      this.prisma.user.findMany({
        where: { createdAt: { gte: ago(SERIES_DAYS) } },
        select: { createdAt: true },
      }),
      // Newest sessions first; one row per person (their most recent one).
      this.prisma.session.findMany({
        orderBy: { lastSeenAt: "desc" },
        distinct: ["userId"],
        take: RECENT,
        select: {
          lastSeenAt: true,
          client: true,
          user: { select: { id: true, name: true, email: true, createdAt: true } },
        },
      }),
    ]);

    const ids = recentSessions.map((s) => s.user.id);
    const pro = new Set(
      (
        await this.prisma.entitlement.findMany({
          where: { userId: { in: ids }, OR: [{ lifetime: true }, { proUntil: { gt: now } }] },
          select: { userId: true },
        })
      ).map((e) => e.userId),
    );

    return {
      totals: { users, onboarded, premium },
      active: { day, week, month, webWeek, appWeek },
      signups: {
        day: signupDay,
        week: signupWeek,
        month: signupMonth,
        series: dailyCounts(
          recentSignups.map((u) => u.createdAt),
          SERIES_DAYS,
          now,
        ),
      },
      recent: recentSessions.map((s) => ({
        id: s.user.id,
        name: s.user.name,
        email: s.user.email,
        lastSeenAt: s.lastSeenAt.toISOString(),
        client: s.client,
        plan: pro.has(s.user.id) ? "PRO" : "FREE",
        joinedAt: s.user.createdAt.toISOString(),
      })),
    };
  }

  /**
   * One person's basics (account, plan, goal kind and dates, usage counts, devices) for the
   * admin's user page. Deliberately no health values or meal contents. Unknown id → 404.
   */
  /**
   * Reopens an account inside its 30-day deletion window (the person emailed support, 2026-12-01).
   * 409 when the account isn't pending deletion; 404 when it's gone (already erased).
   */
  async restore(actor: StaffActor, id: string): Promise<AdminUserDetailDto> {
    if (!usersAdminCan(actor.role, "restore"))
      throw new AppError(403, "Your role on the team can't do that");
    const exists = await this.prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw notFound("User");
    if (!(await this.users.restoreAccount(id)))
      throw new AppError(409, "This account isn't waiting to be deleted");
    return this.detail(actor, id);
  }

  async detail(actor: StaffActor, id: string, now = new Date()): Promise<AdminUserDetailDto> {
    if (!usersAdminCan(actor.role, "read"))
      throw new AppError(403, "Your role on the team can't do that");
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        lastName: true,
        email: true,
        phone: true,
        createdAt: true,
        deleteAfter: true,
      },
    });
    if (!user) throw notFound("User");
    const week = new Date(now.getTime() - 7 * DAY_MS);
    const [
      profile,
      entitlement,
      goal,
      mealsLogged,
      mealsLast7Days,
      lastMeal,
      waterLogs,
      workoutsLogged,
      coachMessages,
      sessions,
    ] = await Promise.all([
      this.prisma.profile.findUnique({
        where: { userId: id },
        select: { onboardedAt: true, timezone: true },
      }),
      this.prisma.entitlement
        .findMany({
          where: { userId: id },
          select: { store: true, lifetime: true, proUntil: true, willRenew: true },
        })
        .then((rows) => bestAccess(rows, now)),
      this.prisma.goal.findFirst({
        where: { userId: id, status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        select: { type: true, startDate: true, targetDate: true },
      }),
      this.prisma.mealLog.count({ where: { userId: id, status: "CONFIRMED" } }),
      this.prisma.mealLog.count({
        where: { userId: id, status: "CONFIRMED", createdAt: { gte: week } },
      }),
      this.prisma.mealLog.findFirst({
        where: { userId: id, status: "CONFIRMED" },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      }),
      this.prisma.waterLog.count({ where: { userId: id } }),
      this.prisma.trainingLog.count({ where: { userId: id } }),
      this.prisma.coachMessage.count({
        where: { conversation: { userId: id }, role: "user", NOT: { text: "" } },
      }),
      this.prisma.session.findMany({
        where: { userId: id },
        orderBy: { lastSeenAt: "desc" },
        take: 10,
        select: { client: true, lastSeenAt: true, createdAt: true, userAgent: true },
      }),
    ]);
    const pro = Boolean(
      entitlement && (entitlement.lifetime || (entitlement.proUntil && entitlement.proUntil > now)),
    );
    const day = (d: Date) => d.toISOString().slice(0, 10);
    return {
      id: user.id,
      deleteAfter: user.deleteAfter?.toISOString() ?? null,
      name: user.name,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone,
      joinedAt: user.createdAt.toISOString(),
      onboardedAt: profile?.onboardedAt?.toISOString() ?? null,
      timezone: profile?.timezone ?? null,
      plan: {
        plan: pro ? "PRO" : "FREE",
        store: entitlement?.store ?? null,
        lifetime: entitlement?.lifetime ?? false,
        proUntil: entitlement?.lifetime ? null : (entitlement?.proUntil?.toISOString() ?? null),
        willRenew: entitlement?.willRenew ?? false,
      },
      goal: goal
        ? { type: goal.type, startDate: day(goal.startDate), targetDate: day(goal.targetDate) }
        : null,
      usage: {
        mealsLogged,
        mealsLast7Days,
        lastMealAt: lastMeal?.createdAt.toISOString() ?? null,
        waterLogs,
        workoutsLogged,
        coachMessages,
      },
      sessions: sessions.map((x) => ({
        client: x.client,
        lastSeenAt: x.lastSeenAt.toISOString(),
        createdAt: x.createdAt.toISOString(),
        userAgent: x.userAgent,
      })),
    };
  }
}
