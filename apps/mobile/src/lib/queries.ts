import type {
  BillingDto,
  HealthStatusDto,
  HealthSummaryDto,
  MeasurementsDto,
  TrainingStateDto,
  TrainingWeekDto,
  CoachMemoryView,
  ProgressDto,
  ReminderListDto,
  SavedMealsDto,
  UsageDto,
} from "@fitr8/contracts";
import { api } from "./api";
import type { Day, Energy, TodayWorkout, WaterDay } from "./types";
import type { PlanResponse } from "./types-plan";

/** Shared query definitions, so screens that show the same data share one cache entry. */
export const dayQuery = { queryKey: ["day"], queryFn: () => api<Day>("/api/dashboard") };
/**
 * One day on Today: null = today (shares `dayQuery`'s cache), else a past day. A past day only
 * changes when something is logged to it (`refreshDay(date)` invalidates exactly that day), so it
 * stays fresh for a long time instead of refetching on every swipe and foreground.
 */
const PAST_DAY_STALE_MS = 30 * 60_000;
export const dayQueryFor = (date: string | null) =>
  date
    ? {
        queryKey: ["day", date],
        queryFn: () => api<Day>(`/api/dashboard?date=${date}`),
        staleTime: PAST_DAY_STALE_MS,
      }
    : dayQuery;

/** Settings-like data that changes only through the app's own saves (which invalidate it). */
const SLOW_STALE_MS = 5 * 60_000;

export const workoutQuery = (energy: Energy = "ok") => ({
  queryKey: ["workout", energy],
  queryFn: () => api<TodayWorkout>(`/api/workouts/today?energy=${energy}`),
});

/** GET /api/progress: Today's Progress card and the Progress screen (same key, one fetch). */
export const progressQuery = { queryKey: ["progress"], queryFn: () => api<ProgressDto>("/api/progress") };
export const waterQuery = { queryKey: ["water"], queryFn: () => api<WaterDay>("/api/water") };

/** GET /api/measurements: each body measurement's newest value (Profile / Measurements). */
export const measurementsQuery = {
  queryKey: ["measurements"],
  queryFn: () => api<MeasurementsDto>("/api/measurements"),
};

/** GET /api/plan: profile, goal, targets and the plan summary (Profile, onboarding, welcome back). */
export const planQuery = {
  queryKey: ["plan"],
  queryFn: () => api<PlanResponse>("/api/plan"),
  staleTime: SLOW_STALE_MS,
};

/**
 * GET /api/billing: plan, renewal and today's limits (FITR8 Premium). Premium is added to the account
 * outside the app, so it's re-read when the app returns to the foreground once a minute old (was
 * "always": every foreground and screen focus refetched it). Pull to refresh on Home re-reads it too.
 */
export const billingQuery = {
  queryKey: ["billing"],
  queryFn: () => api<BillingDto>("/api/billing"),
  staleTime: 60_000,
};

/** GET /api/saved-meals: the user's own repeat meals (builder, one-tap log). */
export const savedMealsQuery = {
  queryKey: ["saved-meals"],
  queryFn: () => api<SavedMealsDto>("/api/saved-meals").then((r) => r.savedMeals),
};

/** GET /api/reminders: the user's reminders; the phone schedules them locally. */
export const remindersQuery = {
  queryKey: ["reminders"],
  queryFn: () => api<ReminderListDto>("/api/reminders"),
};

/** What the coach remembers about the user (GET /api/coach/memories). */
export const coachMemoriesQuery = {
  queryKey: ["coach", "memories"],
  queryFn: () => api<CoachMemoryView[]>("/api/coach/memories"),
};

/** GET /api/usage: photo scans used and left today. */
export const usageQuery = { queryKey: ["usage"], queryFn: () => api<UsageDto>("/api/usage") };

/** GET /api/training: training profile and setup defaults (Premium). */
export const trainingStateQuery = {
  queryKey: ["training", "state"],
  queryFn: () => api<TrainingStateDto>("/api/training"),
  staleTime: SLOW_STALE_MS,
};

/** GET /api/training/week: the week containing `start` (null = this week). */
export const trainingWeekQuery = (start: string | null = null) => ({
  queryKey: ["training", "week", start ?? "current"],
  queryFn: () => api<TrainingWeekDto>(start ? `/api/training/week?start=${start}` : "/api/training/week"),
});

/** GET /api/health-data: connected health apps (Apple Health / Health Connect). */
export const healthStatusQuery = {
  queryKey: ["health", "status"],
  queryFn: () => api<HealthStatusDto>("/api/health-data"),
};

/** GET /api/health-data/summary: steps, heart rate, BMI, SpO2, sleep and recovery today. */
export const healthSummaryQuery = {
  queryKey: ["health", "summary"],
  queryFn: () => api<HealthSummaryDto>("/api/health-data/summary"),
};
