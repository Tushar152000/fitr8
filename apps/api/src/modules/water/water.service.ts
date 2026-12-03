import { Injectable } from "@nestjs/common";
import { localDate } from "@fitr8/domain/dates";
import { waterTarget } from "@fitr8/domain/nutrition";
import { AppError, notFound } from "../../common/errors.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { WorkoutsService } from "../workouts/workouts.service.js";
import { HAS_WEIGHT, weighedOne } from "../progress/weigh-ins.js";

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Everything water reads from the profile, in one query per request. */
const PROFILE_SELECT = {
  activityLevel: true,
  medicalFlag: true,
  remindWater: true,
  glassMl: true,
  timezone: true,
  trainingDaysPerWeek: true,
  birthDate: true,
} as const;
type WaterProfile = NonNullable<Awaited<ReturnType<WaterService["readProfile"]>>>;

/** Water tracking: one row per tap. The daily target is computed from domain rules, never stored. */
@Injectable()
export class WaterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workouts: WorkoutsService,
  ) {}

  readProfile(userId: string) {
    return this.prisma.profile.findUnique({ where: { userId }, select: PROFILE_SELECT });
  }

  /** GET /water: today in the user's timezone (one profile read for the whole request). */
  async today(userId: string) {
    const profile = await this.readProfile(userId);
    if (!profile) throw new AppError(404, "Finish onboarding first");
    return this.getDay(userId, localDate(profile.timezone), profile);
  }

  /** POST /water: log a glass or bottle today; returns the updated day. 404 before onboarding. */
  async addToday(userId: string, ml: number) {
    const profile = await this.readProfile(userId);
    if (!profile) throw new AppError(404, "Finish onboarding first");
    const date = localDate(profile.timezone);
    await this.prisma.waterLog.create({ data: { userId, date, ml }, select: { id: true } });
    return this.getDay(userId, date, profile);
  }

  /** PUT /water/glass: the glass size one "+" tap adds; returns today. 404 before onboarding. */
  async setGlassToday(userId: string, ml: number) {
    const profile = await this.readProfile(userId);
    if (!profile) throw new AppError(404, "Finish onboarding first");
    await this.prisma.profile.update({
      where: { userId },
      data: { glassMl: ml },
      select: { userId: true },
    });
    return this.getDay(userId, localDate(profile.timezone), { ...profile, glassMl: ml });
  }

  /**
   * The day's target (with the numbers behind it), what's been drunk, and each log for undo.
   * `known` is the profile when the caller already read it.
   */
  async getDay(userId: string, date: Date, known?: WaterProfile) {
    const [profile, metric, goal, logs, trainingDay] = await Promise.all([
      known ?? this.readProfile(userId),
      this.prisma.bodyMetric
        .findFirst({
          where: { userId, ...HAS_WEIGHT },
          orderBy: { date: "desc" },
          select: { weightKg: true },
        })
        .then(weighedOne),
      this.prisma.goal.findFirst({
        where: { userId, status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        select: { type: true },
      }),
      this.prisma.waterLog.findMany({
        where: { userId, date },
        orderBy: { createdAt: "asc" },
        select: { id: true, ml: true },
      }),
      this.workouts.isTrainingDay(userId, date, known),
    ]);
    if (!profile || !metric) throw new AppError(404, "Finish onboarding first");

    const target = waterTarget({
      weightKg: metric.weightKg,
      activityLevel: profile.activityLevel,
      trainingDay,
      goalType: goal?.type ?? null,
      medicalFlag: profile.medicalFlag,
    });

    return {
      date: ymd(date),
      targetMl: target.ml,
      reason: target.reason,
      tip: target.tip,
      caution: target.caution,
      consumedMl: logs.reduce((t, l) => t + l.ml, 0),
      logs,
      remind: profile.remindWater,
      glassMl: profile.glassMl,
    };
  }

  /** Log water. Before onboarding there is no day to add to: 404, and nothing is saved. */
  async add(userId: string, date: Date, ml: number) {
    await this.requireProfile(userId);
    await this.prisma.waterLog.create({ data: { userId, date, ml }, select: { id: true } });
  }

  private async requireProfile(userId: string) {
    const profile = await this.prisma.profile.findUnique({
      where: { userId },
      select: { userId: true },
    });
    if (!profile) throw new AppError(404, "Finish onboarding first");
  }

  /** Undo one tap. Only the owner's rows. */
  async remove(userId: string, id: string) {
    const { count } = await this.prisma.waterLog.deleteMany({ where: { id, userId } });
    if (!count) throw notFound("Water entry");
  }
}

export type WaterDay = Awaited<ReturnType<WaterService["getDay"]>>;
