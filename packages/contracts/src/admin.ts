/**
 * The FITR8 admin (/admin): staff, roles and what each section lets the caller do.
 * Sections (the blog first) have their own contracts; roles come from @fitr8/domain/staff.
 */
import { z } from "zod";
import { STAFF_ROLES, type StaffRole } from "@fitr8/domain/staff";

export const StaffInviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter an email address").max(200),
  role: z.enum(STAFF_ROLES),
  name: z.string().trim().max(80).optional(),
});
export type StaffInviteInput = z.infer<typeof StaffInviteSchema>;

export const StaffUpdateSchema = z.object({ role: z.enum(STAFF_ROLES) });
export type StaffUpdateInput = z.infer<typeof StaffUpdateSchema>;

export interface StaffMemberDto {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  /** false until the invited person signs in for the first time. */
  joined: boolean;
  /** Set in ADMIN_EMAILS: always an admin, can't be demoted or removed from the admin UI. */
  fixed: boolean;
}

/** GET /api/admin/me: who is signed in to the admin, and what each section lets them do. */
export interface AdminMeDto {
  staff: StaffMemberDto;
  can: { manageTeam: boolean };
  sections: {
    blog: { publish: boolean; manageContent: boolean; assignAuthor: boolean };
    /** In-app feedback (/admin/feedback): `read` = may open the section. */
    feedback: { read: boolean };
    /** Questions the website help bot couldn't answer (/admin/support). */
    support: { read: boolean; manage: boolean };
    /** Active users and signups (/admin/users, 2026-11-28): `read` = may open the section. */
    users: { read: boolean };
  };
}

/** GET /api/admin/users: who uses FITR8 (sessions' last seen time, accounts' creation time). */
export interface AdminUsersOverviewDto {
  totals: {
    users: number;
    /** Finished onboarding. */
    onboarded: number;
    /** Premium right now (lifetime, or paid until a time in the future). */
    premium: number;
  };
  /**
   * Distinct people seen (any signed-in request) in the last 24 h / 7 days / 30 days. A session's
   * last seen time is refreshed at most once a day, so "today" can lag by up to a day.
   */
  active: { day: number; week: number; month: number; webWeek: number; appWeek: number };
  /** New accounts in the last 24 h / 7 days / 30 days, and per UTC day for the last 14 days. */
  signups: { day: number; week: number; month: number; series: { date: string; count: number }[] };
  /** The 25 most recently active people, newest first. */
  recent: {
    id: string;
    name: string | null;
    email: string | null;
    lastSeenAt: string;
    client: "WEB" | "MOBILE";
    plan: "FREE" | "PRO";
    joinedAt: string;
  }[];
}

/**
 * GET /api/admin/users/:id (2026-11-28): one person's basics for the admin — account, plan, goal
 * type and dates, how much they use FITR8 and their signed-in devices. No health values (weight,
 * measurements, health-app data) and no meal contents.
 */
export interface AdminUserDetailDto {
  id: string;
  /** Deletion asked: the account is closed and is erased at this time (ISO); null = active. */
  deleteAfter: string | null;
  name: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  joinedAt: string;
  onboardedAt: string | null;
  timezone: string | null;
  plan: {
    plan: "FREE" | "PRO";
    /** APP_STORE, PLAY_STORE, TEST… when they have (or had) an entitlement. */
    store: string | null;
    lifetime: boolean;
    /** When Premium ends (or ended); null for lifetime or never Premium. */
    proUntil: string | null;
    willRenew: boolean;
  };
  /** The active goal's kind and dates (no weights). */
  goal: {
    type: "FAT_LOSS" | "MUSCLE_GAIN" | "RECOMPOSITION";
    startDate: string;
    targetDate: string;
  } | null;
  usage: {
    mealsLogged: number;
    mealsLast7Days: number;
    lastMealAt: string | null;
    waterLogs: number;
    workoutsLogged: number;
    /** Messages they typed to the coach. */
    coachMessages: number;
  };
  /** Signed-in devices, most recently seen first. */
  sessions: {
    client: "WEB" | "MOBILE";
    lastSeenAt: string;
    createdAt: string;
    userAgent: string | null;
  }[];
}
