import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@fitr8/db";
import { ACCOUNT_DELETE_GRACE_DAYS } from "@fitr8/contracts";
import type {
  DeleteAccountInput,
  PreferredNameInput,
  RemindersInput,
  UploadUrlInput,
} from "@fitr8/contracts";
import { isWelcomeBack, shouldTouchActivity } from "@fitr8/domain/activity";
import { localDate, mealDateProblem, parseDateOnly } from "@fitr8/domain/dates";
import { ageFromBirthDate } from "@fitr8/domain/nutrition";
import { PHONE_TAKEN } from "@fitr8/domain/person";
import { AppError, notFound } from "../../common/errors.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { JobQueue } from "../../infra/queue/job-queue.service.js";
import { StorageService } from "../../infra/storage/storage.service.js";
import { BillingService } from "../billing/billing.service.js";
import { proRequired } from "../billing/pro-required.js";
import { PhotoPurgeService } from "./photo-purge.service.js";
import { WELCOME_EMAIL_QUEUE, type WelcomeEmailData } from "./welcome-email.js";

export const DEFAULT_TIMEZONE = "Asia/Kolkata";

/** The profile as GET /me sends it: everything the apps read, no owner id or row timestamps. */
const ME_PROFILE_SELECT = {
  sex: true,
  birthDate: true,
  heightCm: true,
  activityLevel: true,
  dietType: true,
  experience: true,
  equipment: true,
  trainingDaysPerWeek: true,
  sessionMinutes: true,
  injuries: true,
  medicalFlag: true,
  medicalNote: true,
  timezone: true,
  remindLunch: true,
  remindDinner: true,
  remindWater: true,
  remindMeals: true,
  remindWeighIn: true,
  onboardedAt: true,
} as const;

/**
 * The first day the user has in the app (YYYY-MM-DD): the local day they signed up, or an earlier
 * day a meal was back-filled to. The app's day switcher and calendar don't go further back.
 */
function startedOn(createdAt: Date, timezone: string, firstMealDate?: Date): string {
  const signup = localDate(timezone, createdAt);
  const first = firstMealDate && firstMealDate < signup ? firstMealDate : signup;
  return first.toISOString().slice(0, 10);
}

export interface NewUser {
  email: string;
  name: string | null;
  image: string | null;
  emailVerified: Date | null;
}

/**
 * One CSV cell, quoted when it holds a quote, comma or newline. Text that a spreadsheet would run as
 * a formula (starting with = + - @, tab or CR: a meal named "=HYPERLINK(…)") gets a leading ' so it
 * stays text. Numbers are written as they are (a negative number is not a formula).
 */
export const csvCell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Identity and per-user settings every other module needs (timezone → the user's "today"). */
/** How long the signed profile-photo URL in GET /api/me stays valid (the app refetches /me well within it). */
const PHOTO_URL_SECONDS = 24 * 60 * 60;

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly billing: BillingService,
    private readonly jobs: JobQueue,
    private readonly photoPurge: PhotoPurgeService,
  ) {}

  async timezone(userId: string): Promise<string> {
    const profile = await this.prisma.profile.findUnique({
      where: { userId },
      select: { timezone: true },
    });
    return profile?.timezone ?? DEFAULT_TIMEZONE;
  }

  /** The user's local calendar date as a UTC-midnight Date (for @db.Date columns). */
  async today(userId: string): Promise<Date> {
    return localDate(await this.timezone(userId));
  }

  /**
   * The day a meal is logged on: `ymd` when given (a forgotten meal, up to MEAL_BACKFILL_DAYS back),
   * else today. 400 for a future day or one too far back.
   */
  async mealDate(userId: string, ymd?: string): Promise<Date> {
    return this.mealDateIn(await this.timezone(userId), ymd);
  }

  /** `mealDate` for a caller that already read the user's timezone. */
  mealDateIn(timezone: string, ymd?: string): Date {
    const today = localDate(timezone);
    if (!ymd) return today;
    const date = parseDateOnly(ymd);
    const problem = mealDateProblem(date, today);
    if (problem) throw new AppError(400, problem);
    return date;
  }

  /** The user with this (lower-cased) email, if any. Used by sign-in to link a new identity. */
  async findIdByEmail(email: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      select: { id: true },
    });
    return user?.id ?? null;
  }

  /** Email (lower-cased), name and photo: the blog uses them to match staff and fill author profiles. */
  async identity(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, name: true, lastName: true, image: true },
    });
  }

  /**
   * A new account, and its welcome email queued. Throws Prisma P2002 if the email was taken
   * meanwhile (the caller retries).
   */
  async create(input: NewUser): Promise<string> {
    const user = await this.prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        name: input.name,
        image: input.image,
        emailVerified: input.emailVerified,
      },
      select: { id: true },
    });
    this.queueWelcomeEmail(user.id);
    return user.id;
  }

  /**
   * Queues the one-time welcome email (`WelcomeEmailJob`). Never awaited and never fails sign-in:
   * without Redis the job runs inline in the background.
   */
  private queueWelcomeEmail(userId: string) {
    this.jobs
      .enqueue<WelcomeEmailData>(WELCOME_EMAIL_QUEUE, { userId })
      .catch((err: unknown) => this.logger.warn({ err, userId }, "welcome email not sent"));
  }

  /** Fills name, avatar and email verification from a sign-in where they're still empty; never overwrites. */
  async fillMissing(userId: string, from: Partial<Omit<NewUser, "email">>) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, image: true, emailVerified: true },
    });
    if (!user) return;
    const data = {
      ...(!user.name && from.name ? { name: from.name } : {}),
      ...(!user.image && from.image ? { image: from.image } : {}),
      ...(!user.emailVerified && from.emailVerified ? { emailVerified: from.emailVerified } : {}),
    };
    if (Object.keys(data).length) await this.prisma.user.update({ where: { id: userId }, data });
  }

  /**
   * The app's launch call. Also records the visit (hourly at most) as activity, except while a
   * "welcome back" is pending, so that prompt survives restarts until it is answered or dismissed.
   */
  async me(userId: string, now = new Date()) {
    // The user row, the plan and the first meal don't depend on each other: read them together.
    const userP = this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        lastName: true,
        phone: true,
        email: true,
        image: true,
        imageKey: true,
        lastActiveAt: true,
        createdAt: true,
        profile: { select: ME_PROFILE_SELECT },
      },
    });
    const [user, plan, firstMeal] = await Promise.all([
      userP,
      this.billing.plan(userId),
      this.prisma.mealLog.findFirst({
        where: { userId },
        orderBy: { date: "asc" },
        select: { date: true },
      }),
    ]);
    const { profile, lastActiveAt, imageKey, image, createdAt, ...rest } = user;
    const activity = { onboardedAt: profile?.onboardedAt ?? null, lastActiveAt };
    const [photo] = await Promise.all([
      this.storage.presignReadOrNull(imageKey, PHOTO_URL_SECONDS),
      shouldTouchActivity(activity, now) ? this.markActive(userId, now) : null,
    ]);
    return {
      ...rest,
      image: photo ?? image,
      hasPhoto: Boolean(imageKey),
      onboarded: Boolean(profile?.onboardedAt),
      welcomeBack: isWelcomeBack(activity, now),
      profile,
      plan,
      startedOn: startedOn(createdAt, profile?.timezone ?? DEFAULT_TIMEZONE, firstMeal?.date),
    };
  }

  /**
   * The profile facts the coach personalises with: who the user is and how they train. Null before
   * onboarding. No contact details (email, phone) — the coach never needs them.
   */
  async coachProfile(userId: string, now = new Date()) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, profile: true },
    });
    const p = user?.profile;
    if (!p) return null;
    return {
      name: user.name,
      sex: p.sex,
      age: ageFromBirthDate(p.birthDate, now),
      heightCm: p.heightCm,
      activityLevel: p.activityLevel,
      dietType: p.dietType,
      experience: p.experience,
      equipment: p.equipment,
      trainingDaysPerWeek: p.trainingDaysPerWeek,
      sessionMinutes: p.sessionMinutes,
      injuries: p.injuries,
      medicalFlag: p.medicalFlag,
      medicalNote: p.medicalFlag ? p.medicalNote : null,
      timezone: p.timezone,
    };
  }

  /**
   * Claims the one-time welcome email: true for exactly one caller per user, and only while the
   * user has an email. Returns where to send it, or null when it was already sent (or can't be).
   */
  async claimWelcomeEmail(
    userId: string,
    now = new Date(),
  ): Promise<{ email: string; name: string | null } | null> {
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, welcomeEmailSentAt: null, email: { not: null } },
      data: { welcomeEmailSentAt: now },
    });
    if (!count) return null;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, name: true },
    });
    return user?.email ? { email: user.email, name: user.name } : null;
  }

  /** Gives the claim back after a failed send so a retry can try again. */
  async releaseWelcomeEmail(userId: string) {
    await this.prisma.user.updateMany({
      where: { id: userId },
      data: { welcomeEmailSentAt: null },
    });
  }

  /** When the user last used the app (null for accounts that predate tracking). */
  async lastActiveAt(userId: string): Promise<Date | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { lastActiveAt: true },
    });
    return user?.lastActiveAt ?? null;
  }

  /** The user is here now: ends a pending "welcome back" (answered, or "Not now"). */
  async markActive(userId: string, now = new Date()) {
    await this.prisma.user.update({ where: { id: userId }, data: { lastActiveAt: now } });
  }

  /**
   * Onboarding step 1: first name, last name, phone. Google sign-in won't overwrite them. Omitted
   * fields stay as they are; a null phone clears it.
   */
  async setName(userId: string, { name, lastName, phone }: PreferredNameInput) {
    if (phone && !(await this.phoneAvailable(userId, phone))) throw new AppError(409, PHONE_TAKEN);
    try {
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          name,
          ...(lastName !== undefined ? { lastName } : {}),
          ...(phone !== undefined ? { phone } : {}),
        },
      });
    } catch (err) {
      // Someone else saved the same number between the check and the write.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")
        throw new AppError(409, PHONE_TAKEN);
      throw err;
    }
    return this.me(userId);
  }

  /** Profile photo step 1: a signed URL the client PUTs the (compressed) image to. */
  async photoUploadUrl(userId: string, { contentType }: UploadUrlInput) {
    const key = this.storage.avatarKey(userId, contentType);
    return { key, uploadUrl: await this.storage.presignUpload(key, contentType), expiresIn: 300 };
  }

  /** Profile photo step 2: use the uploaded key (the caller's own); the previous photo is deleted. */
  async setPhoto(userId: string, key: string | null) {
    if (key && !key.startsWith(`avatars/${userId}/`))
      throw new AppError(403, "Photo does not belong to you");
    // Compare-and-set on the key we read, so two changes racing each other can't both "replace" the
    // same old photo and leave the loser's upload orphaned: the loser re-reads and replaces the winner's.
    let previous: string | null = null;
    for (let attempt = 0; ; attempt++) {
      ({ imageKey: previous } = await this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { imageKey: true },
      }));
      const { count } = await this.prisma.user.updateMany({
        where: { id: userId, imageKey: previous },
        data: { imageKey: key },
      });
      if (count) break;
      if (attempt >= 4) throw new AppError(409, "Your photo changed meanwhile. Try again.");
    }
    // Best effort and not awaited: a storage hiccup must not fail the change.
    if (previous && previous !== key)
      void this.storage
        .deleteObject(previous)
        .catch((err) =>
          this.logger.warn(
            `Old profile photo ${previous} not removed: ${err instanceof Error ? err.message : err}`,
          ),
        );
    return this.me(userId);
  }

  /** True unless another account has this E.164 number (your own counts as available). */
  async phoneAvailable(userId: string, phone: string): Promise<boolean> {
    const owner = await this.prisma.user.findUnique({ where: { phone }, select: { id: true } });
    return !owner || owner.id === userId;
  }

  /**
   * Save the built-in reminder switches (Profile / Reminders: meals, water, weekly weigh-in; the
   * legacy lunch / dinner switches from older app builds). Omitted = unchanged.
   */
  async setReminders(userId: string, { meals, water, weighIn, lunch, dinner }: RemindersInput) {
    const profile = await this.prisma.profile.findUnique({
      where: { userId },
      select: { userId: true },
    });
    if (!profile) throw new AppError(404, "Finish onboarding first");
    return this.prisma.profile.update({
      where: { userId },
      data: {
        ...(meals !== undefined ? { remindMeals: meals } : {}),
        ...(water !== undefined ? { remindWater: water } : {}),
        ...(weighIn !== undefined ? { remindWeighIn: weighIn } : {}),
        ...(lunch !== undefined ? { remindLunch: lunch } : {}),
        ...(dinner !== undefined ? { remindDinner: dinner } : {}),
      },
      select: {
        remindMeals: true,
        remindWater: true,
        remindWeighIn: true,
        remindLunch: true,
        remindDinner: true,
      },
    });
  }

  /**
   * Design 13 "Export CSV": every confirmed meal item plus weigh-ins, as one CSV document.
   * Read-only over the meals and progress tables; the user's own rows only. Premium only
   * (2026-12-01): free users get a 402 (the app opens the Premium screen); anyone can still ask
   * for a copy of their data by email (Privacy §8).
   */
  async exportCsv(userId: string): Promise<{ filename: string; csv: string }> {
    if (!(await this.billing.limits(userId)).dataExport)
      throw proRequired(
        "data_export",
        "Exporting your data is part of FITR8 Premium. You can still ask us for a copy by email.",
      );
    const [meals, metrics] = await Promise.all([
      this.prisma.mealLog.findMany({
        where: { userId, status: "CONFIRMED" },
        include: { items: true },
        orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      }),
      this.prisma.bodyMetric.findMany({ where: { userId }, orderBy: { date: "asc" } }),
    ]);

    const rows = [
      [
        "type",
        "date",
        "meal",
        "item",
        "quantity",
        "unit",
        "grams",
        "kcal",
        "protein_g",
        "carbs_g",
        "fat_g",
        "note",
      ],
    ];
    for (const m of meals) {
      for (const i of m.items) {
        rows.push([
          "meal_item",
          m.date.toISOString().slice(0, 10),
          m.mealType.toLowerCase(),
          i.name,
          String(i.quantity),
          i.unit,
          String(Math.round(i.grams)),
          String(Math.round(i.kcal)),
          String(Math.round(i.proteinG * 10) / 10),
          String(Math.round(i.carbsG * 10) / 10),
          String(Math.round(i.fatG * 10) / 10),
          m.note ?? "",
        ]);
      }
    }
    // A row with a weight is a weigh-in; one without is a measurement-only day. The other
    // measurements go in the note: "waist 88 cm; neck 38 cm; …; body fat 18.2%".
    for (const b of metrics) {
      const measures = [
        ["waist", b.waistCm],
        ["neck", b.neckCm],
        ["chest", b.chestCm],
        ["hips", b.hipCm],
        ["arms", b.armCm],
      ] as const;
      const note = [
        ...measures.filter(([, v]) => v != null).map(([label, v]) => `${label} ${v} cm`),
        ...(b.bodyFatPct != null ? [`body fat ${Math.round(b.bodyFatPct * 10) / 10}%`] : []),
      ].join("; ");
      rows.push([
        b.weightKg != null ? "weigh_in" : "measurement",
        b.date.toISOString().slice(0, 10),
        "",
        b.weightKg != null ? "weight_kg" : "",
        b.weightKg != null ? String(b.weightKg) : "",
        b.weightKg != null ? "kg" : "",
        "",
        "",
        "",
        "",
        "",
        note,
      ]);
    }

    return {
      filename: `fitr8-export-${new Date().toISOString().slice(0, 10)}.csv`,
      csv: rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n",
    };
  }

  /**
   * Deletes the user and everything they own (all relations cascade). Any reasons or feedback are
   * kept in the same transaction, with no link to the user: only how many days the account existed.
   * The same transaction records a `photo_purges` row, so the photos in storage are removed even if
   * storage is down right now: `PhotoPurgeService` tries at once and retries hourly until it works.
   */
  /**
   * DELETE /account (30-day deletion, 2026-12-01): stores the optional reasons (without the user),
   * closes the account (`deleteAfter` = now + ACCOUNT_DELETE_GRACE_DAYS, every session ended,
   * sign-in refused by `IdentityService`) and leaves the erasing to `AccountPurgeService`, which
   * calls `purgeAccount` once the date passes. Until then support can `restoreAccount`.
   */
  async deleteAccount(
    userId: string,
    { reasons, feedback }: DeleteAccountInput = { reasons: [] },
    now = new Date(),
  ): Promise<Date> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { createdAt: true },
    });
    if (!user) throw notFound("User");
    // Website Premium must stop charging before the account closes (2026-12-02).
    await this.billing.stopRenewalsForDeletion(userId);
    const said = reasons.length > 0 || Boolean(feedback);
    const deleteAfter = new Date(now.getTime() + ACCOUNT_DELETE_GRACE_DAYS * 86_400_000);
    await this.prisma.$transaction([
      ...(said
        ? [
            this.prisma.accountDeletionFeedback.create({
              data: {
                reasons,
                feedback: feedback || null,
                accountAgeDays: Math.floor((now.getTime() - user.createdAt.getTime()) / 86_400_000),
              },
            }),
          ]
        : []),
      this.prisma.user.update({ where: { id: userId }, data: { deleteAfter } }),
      this.prisma.session.deleteMany({ where: { userId } }),
      this.prisma.authCode.deleteMany({ where: { userId } }),
    ]);
    return deleteAfter;
  }

  /** When the account is due to be erased, or null for an active account (sign-in checks it). */
  async pendingDeletion(userId: string): Promise<Date | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { deleteAfter: true },
    });
    return user?.deleteAfter ?? null;
  }

  /** Support: reopen an account still inside its 30 days. False when it isn't pending deletion. */
  async restoreAccount(userId: string): Promise<boolean> {
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, deleteAfter: { not: null } },
      data: { deleteAfter: null },
    });
    return count > 0;
  }

  /**
   * Erases an account for good (its 30 days are up): every row that belongs to it (cascades),
   * label scans unlinked, and its photos removed from storage (with hourly retries,
   * `PhotoPurgeService`). Only for accounts pending deletion; a restored account is left alone.
   */
  async purgeAccount(userId: string, now = new Date()): Promise<boolean> {
    const due = await this.prisma.user.findFirst({
      where: { id: userId, deleteAfter: { lte: now } },
      select: { id: true },
    });
    if (!due) return false;
    await this.prisma.$transaction([
      // Label-scanned foods stay for everyone else, unlinked (Privacy §6 "Shared food data").
      this.prisma.food.updateMany({
        where: { submittedById: userId },
        data: { submittedById: null },
      }),
      this.prisma.user.delete({ where: { id: userId } }),
      this.prisma.photoPurge.upsert({ where: { userId }, create: { userId }, update: {} }),
    ]);
    await this.photoPurge.purge(userId);
    return true;
  }
}
