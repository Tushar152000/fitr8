import { z } from "zod";
import { ageFromBirthDate } from "@fitr8/domain/nutrition";
import { normalizePhone } from "@fitr8/domain/person";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
/** YYYY-MM-DD that is a real day ("2026-02-31" and "2026-13-45" are refused, not rolled over). */
const calendarYmd = ymd.refine((d) => {
  const t = Date.parse(`${d}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(d);
}, "Not a calendar date");

/** Who can use FITR8: 13 or older (Terms §2, Privacy §10); over 100 is a typo. Same as the apps. */
export const MIN_AGE_YEARS = 13;
export const MAX_AGE_YEARS = 100;

export const OnboardingSchema = z
  .object({
    sex: z.enum(["MALE", "FEMALE"]),
    birthDate: ymd.refine(
      (d) => {
        const age = ageFromBirthDate(new Date(`${d}T00:00:00Z`));
        return age >= MIN_AGE_YEARS && age <= MAX_AGE_YEARS;
      },
      { message: `Check your date of birth: FITR8 is for ages ${MIN_AGE_YEARS} and up` },
    ),
    heightCm: z.number().min(120).max(230),
    weightKg: z.number().min(30).max(250),
    waistCm: z.number().min(40).max(200).optional(),
    neckCm: z.number().min(20).max(70).optional(),
    hipCm: z.number().min(50).max(200).optional(),
    activityLevel: z.enum(["SEDENTARY", "LIGHT", "MODERATE", "VERY_ACTIVE", "ATHLETE"]),
    dietType: z.enum(["VEG", "NON_VEG", "EGGETARIAN", "VEGAN"]),
    experience: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]),
    equipment: z.enum(["FULL_GYM", "DUMBBELLS", "BODYWEIGHT"]),
    trainingDaysPerWeek: z.number().int().min(2).max(6).default(3),
    sessionMinutes: z.number().int().min(15).max(120).default(45),
    injuries: z.array(z.string().max(60)).max(10).default([]),
    medicalFlag: z.boolean().default(false),
    /** "Tell us about it" under the medical checkbox; ignored when the box isn't ticked. */
    medicalNote: z.string().trim().max(500).optional(),
    timezone: z.string().default("Asia/Kolkata"),
    goal: z.object({
      type: z.enum(["FAT_LOSS", "MUSCLE_GAIN", "RECOMPOSITION"]),
      targetWeightKg: z.number().min(30).max(250).optional(),
      targetBodyFatPct: z.number().min(5).max(50).optional(),
      targetDate: ymd,
    }),
  })
  .refine(
    (d) => d.goal.type === "RECOMPOSITION" || d.goal.targetWeightKg || d.goal.targetBodyFatPct,
    {
      message: "Give a target weight or target body fat",
      path: ["goal"],
    },
  )
  .refine((d) => !d.goal.targetBodyFatPct || (d.waistCm && d.neckCm), {
    message: "A body-fat goal needs waist and neck measurements",
    path: ["waistCm"],
  });

export type OnboardingInput = z.infer<typeof OnboardingSchema>;

export const MealTypeSchema = z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]);

export const UploadUrlSchema = z.object({
  /** No HEIC: the AI models can't read it (the apps upload JPEG). */
  contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(10 * 1024 * 1024),
});

export const CreateMealSchema = z.discriminatedUnion("source", [
  z.object({
    source: z.literal("PHOTO"),
    mealType: MealTypeSchema,
    photoKey: z.string().min(1),
    date: ymd.optional(),
  }),
  z.object({
    source: z.literal("TEXT"),
    mealType: MealTypeSchema,
    text: z.string().min(2).max(500),
    date: ymd.optional(),
  }),
  // No AI: an empty meal the user fills from the food database (e.g. after the daily AI limit).
  z.object({
    source: z.literal("MANUAL"),
    mealType: MealTypeSchema,
    date: ymd.optional(),
  }),
]);

/** One item as the user confirmed it (meal review, saved-meal builder). */
export const MealItemInputSchema = z.object({
  id: z.string().optional(), // existing item, if the user edited one
  foodId: z.string().optional(),
  name: z.string().min(1).max(200),
  quantity: z.number().positive(),
  unit: z.string().min(1).max(30),
  grams: z.number().positive().max(3000),
  // Only used when the item isn't in the food list (an AI estimate).
  per100g: z
    .object({
      kcal: z.number().nonnegative().max(900),
      protein: z.number().nonnegative().max(100),
      carbs: z.number().nonnegative().max(100),
      fat: z.number().nonnegative().max(100),
    })
    .optional(),
  isLiquid: z.boolean().optional(),
});

export const ConfirmMealSchema = z.object({
  /** At most 40 foods in one meal (each is priced with its own lookup). */
  items: z.array(MealItemInputSchema).min(1).max(40),
  note: z.string().trim().max(500).nullable().optional(),
  /** Move the meal to another slot (it starts in the slot for the time it was logged). */
  mealType: MealTypeSchema.optional(),
});

/** Re-run analysis; with a note ("small cup, 2 sachets sugar") or without (plain retry). */
export const RecheckSchema = z.object({
  note: z.string().trim().min(2).max(500).optional(),
});

export const CheckinSchema = z.object({
  /** A real day, not in the future (the API checks that against the user's time zone). */
  date: calendarYmd.optional(),
  weightKg: z.number().min(30).max(250),
  waistCm: z.number().min(40).max(200).optional(),
  neckCm: z.number().min(20).max(70).optional(),
  hipCm: z.number().min(50).max(200).optional(),
});

/** PATCH /api/checkins/:date — correct that day's weigh-in (Progress → a weekly check-in row). */
export const CheckinUpdateSchema = z.object({
  weightKg: z.number().min(30).max(250),
});

/** The `:date` of PATCH / DELETE /api/checkins/:date (one weigh-in per user per day). */
export const CheckinDateSchema = calendarYmd;

/** `?date=YYYY-MM-DD` on day reads (GET /meals, /dashboard): optional, a real calendar day. */
export const DateQuerySchema = z.object({ date: calendarYmd.optional() });

/** True for an IANA time zone this runtime knows ("Asia/Kolkata"); false for anything else. */
export function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/**
 * PATCH /api/profile/timezone: the phone's current zone (the app sends it when it comes to the
 * foreground). Only the profile's zone changes: no plan or target is recomputed.
 */
export const TimezoneSchema = z.object({
  timezone: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .refine(isTimeZone, "Not a time zone (use an IANA name such as Asia/Kolkata)"),
});

export const ParseItemsSchema = z.object({
  text: z.string().trim().min(2).max(300),
  mealType: MealTypeSchema,
});

export const RelogSchema = z.object({
  mealId: z.string().min(1),
  mealType: MealTypeSchema,
  date: ymd.optional(),
});

export const GoalOptionSchema = z.object({
  choice: z.enum(["KEEP_GOAL", "KEEP_DATE"]),
});

/**
 * POST /api/welcome-back: back after a long break (MeDto.welcomeBack), only the numbers that change
 * over time. Sex, birth date, diet, experience and the goal are kept. Ranges match onboarding.
 */
export const WelcomeBackSchema = z.object({
  weightKg: z.number().min(30).max(250),
  heightCm: z.number().min(120).max(230),
  /** Needed when the active goal is a body-fat target (fresh body fat from the Navy formula). */
  waistCm: z.number().min(40).max(200).optional(),
  neckCm: z.number().min(20).max(70).optional(),
  hipCm: z.number().min(50).max(200).optional(),
  activityLevel: z.enum(["SEDENTARY", "LIGHT", "MODERATE", "VERY_ACTIVE", "ATHLETE"]),
  equipment: z.enum(["FULL_GYM", "DUMBBELLS", "BODYWEIGHT"]),
  trainingDaysPerWeek: z.number().int().min(2).max(6),
  sessionMinutes: z.number().int().min(15).max(120),
  injuries: z.array(z.string().max(60)).max(10),
  /** Pregnancy or a medical condition can start during a break: no calorie deficit when true. */
  medicalFlag: z.boolean(),
  timezone: z.string().default("Asia/Kolkata"),
});

/**
 * PATCH /api/profile/reminders: the built-in reminder switches; omitted = unchanged. `meals`,
 * `water` and `weighIn` are Profile / Reminders' three switches (times: REMINDER_SCHEDULE in
 * ./profile-extras.ts). `lunch` / `dinner` are the old design-13 switches, still accepted from
 * app builds that predate `meals`.
 */
export const RemindersSchema = z.object({
  meals: z.boolean().optional(),
  water: z.boolean().optional(),
  weighIn: z.boolean().optional(),
  /** @deprecated Older app builds only; use `meals`. */
  lunch: z.boolean().optional(),
  /** @deprecated Older app builds only; use `meals`. */
  dinner: z.boolean().optional(),
});

/**
 * Onboarding step 1, "About you": first name, last name, phone. Last name and phone are optional
 * here so older app builds that send only `name` keep working (the UIs require the last name).
 * Omitted → unchanged; phone `null` or "" → cleared. Phones are stored as E.164 (domain `phone`).
 */
/** Why the user is leaving (Profile → Delete account). Every field is optional. */
export const DELETE_REASONS = [
  "logging_effort",
  "inaccurate",
  "price",
  "goal_reached",
  "privacy",
  "other_app",
  "other",
] as const;
/**
 * Days between asking to delete the account and it being erased for good (2026-12-01). In between
 * the account is closed (signed out, sign-in blocked) and support can restore it on request.
 */
export const ACCOUNT_DELETE_GRACE_DAYS = 30;

export const DeleteAccountSchema = z.object({
  reasons: z.array(z.enum(DELETE_REASONS)).max(DELETE_REASONS.length).default([]),
  feedback: z.string().trim().max(1000).optional(),
});

export const PreferredNameSchema = z.object({
  name: z.string().trim().min(1).max(60),
  lastName: z.string().trim().min(1).max(60).optional(),
  phone: z
    .string()
    .max(32)
    .nullable()
    .optional()
    .transform((v, ctx) => {
      if (v === undefined) return undefined;
      if (v === null || v.trim() === "") return null;
      const e164 = normalizePhone(v);
      if (!e164) {
        ctx.addIssue({
          code: "custom",
          message: "Enter a valid phone number, with the country code if it isn't Indian",
        });
        return z.NEVER;
      }
      return e164;
    }),
});

/** GET /api/profile/phone-check?phone= — is this number free for the signed-in user? */
export const PhoneCheckQuerySchema = z.object({
  phone: z
    .string()
    .max(32)
    .transform((v, ctx) => {
      const e164 = normalizePhone(v);
      if (!e164) {
        ctx.addIssue({ code: "custom", message: "Enter a valid phone number" });
        return z.NEVER;
      }
      return e164;
    }),
});

/** One water tap: a glass (250 ml), a bottle (500 ml), or a custom amount. */
export const WaterAddSchema = z.object({
  ml: z.number().int().min(50).max(2000),
});

/** The glass sizes the Home hydration card offers (ml); one "+" tap adds one glass. */
export const GLASS_SIZES = [150, 200, 250, 300, 350, 500] as const;
export const DEFAULT_GLASS_ML = 250;

/**
 * PUT /api/water/glass: the user's glass size. Saved on the account (2026-12-02, user: the size went
 * back to 250 on its own), so it holds across restarts, reinstalls, phones and the web.
 */
export const WaterGlassSchema = z.object({
  ml: z
    .number()
    .int()
    .refine((n) => (GLASS_SIZES as readonly number[]).includes(n), "Pick one of the glass sizes"),
});

/** Longest message the website's contact form accepts. */
export const CONTACT_MESSAGE_MAX = 2000;

/**
 * The website's "Contact us" form (POST /api/contact, no sign-in). `website` is a honeypot field
 * hidden from people; bots that fill it get a quiet success and nothing is sent.
 */
export const ContactMessageSchema = z.object({
  // No line breaks in the name: it goes into the email subject and Reply-To.
  name: z
    .string()
    .trim()
    .min(1, "Tell us your name.")
    .max(100)
    .regex(/^[^\r\n]*$/, "Use one line for your name."),
  email: z.string().trim().email("Enter an email we can reply to.").max(254),
  message: z
    .string()
    .trim()
    .min(10, "Write a little more so we can help.")
    .max(CONTACT_MESSAGE_MAX),
  website: z.string().max(200).optional(),
});

export const QuickAddSchema = z.object({
  foodId: z.string().min(1),
  mealType: MealTypeSchema,
  quantity: z.number().positive().max(100),
  unit: z.string().min(1).max(20),
  grams: z.number().positive().max(5000),
  date: ymd.optional(),
});

export const LabelScanSchema = z.object({
  photoKey: z.string().min(1),
  barcode: z.string().max(20).optional(),
  name: z.string().max(120).optional(),
});

export const LabelSaveSchema = z.object({
  name: z.string().trim().min(2).max(120),
  per100g: z.object({
    kcal: z.number().nonnegative().max(900),
    protein: z.number().nonnegative().max(100),
    carbs: z.number().nonnegative().max(100),
    fat: z.number().nonnegative().max(100),
  }),
  servingSizeG: z.number().positive().max(2000).optional(),
  servingLabel: z.string().max(60).optional(),
  quantity: z.number().positive().max(100),
  unit: z.string().min(1).max(20),
  grams: z.number().positive().max(5000),
  mealType: MealTypeSchema,
  isLiquid: z.boolean().default(false),
  date: ymd.optional(),
});

export const EnergySchema = z.enum(["great", "ok", "tired"]);

export const WorkoutLogSchema = z.object({
  planId: z.string().min(1),
  exerciseSlug: z.string().min(1),
  sets: z
    .array(
      z.object({
        kg: z.number().nonnegative().max(500).nullable(),
        reps: z.number().int().min(0).max(300),
        rir: z.number().int().min(0).max(5).optional(),
      }),
    )
    .min(1)
    .max(10),
});

export const LogItemsSchema = z.object({
  mealType: MealTypeSchema,
  date: ymd.optional(),
  items: z
    .array(
      z.object({
        foodId: z.string().min(1),
        quantity: z.number().positive().max(100),
        unit: z.string().min(1).max(20),
        grams: z.number().positive().max(5000),
      }),
    )
    .min(1)
    .max(10),
});

// ---------- Saved meals (a user's own repeat meals, one tap to log) ----------

const savedMealName = z.string().trim().min(1, "Give it a name").max(60);

/** A saved meal from items (builder screen, or "Save as a meal" on review). Priced on the server. */
export const SavedMealSchema = z.object({
  name: savedMealName,
  /** The slot it's usually eaten in; only a default when logging it. */
  mealType: MealTypeSchema.nullable().optional(),
  items: z
    .array(MealItemInputSchema.omit({ id: true }))
    .min(1)
    .max(30),
});

/** Log a saved meal to a slot, today or a recent `date`. */
export const LogSavedMealSchema = z.object({
  mealType: MealTypeSchema,
  date: ymd.optional(),
});

// ---------- Reminders (scheduled on the phone; the server only stores them) ----------

/** One 5-field cron rule (L, L-1, 1#1, 5L and month names allowed). Checked on the server (domain `parseRules`). */
const cron = z
  .string()
  .trim()
  .max(120)
  .regex(/^\S+(\s+\S+){4}$/, "Use a 5-part schedule: minute hour day month weekday");

export const ReminderSchema = z.object({
  title: z.string().trim().min(1, "Give it a title").max(60),
  description: z.string().trim().max(200).nullable().optional(),
  /** One rule per day-and-time pattern, e.g. ["0 9 1 * *", "0 18 L-1 * *"]. */
  crons: z.array(cron).min(1, "Add a time for the reminder").max(6),
  enabled: z.boolean().optional(),
  /** The words it was made from, kept so the user recognises it. */
  prompt: z.string().trim().max(300).nullable().optional(),
});

export const ReminderUpdateSchema = ReminderSchema.omit({ prompt: true }).partial();

/** "Remind me to take creatine every day at 9 am" → a draft to review. Nothing is saved. */
export const ReminderParseSchema = z.object({
  text: z.string().trim().min(3, "Tell us what to remind you about, and when").max(300),
});

// ---------- Inferred input types (one per schema) ----------
export type MealTypeValue = z.infer<typeof MealTypeSchema>;
export type UploadUrlInput = z.infer<typeof UploadUrlSchema>;
export type CreateMealInput = z.infer<typeof CreateMealSchema>;
export type ConfirmMealInput = z.infer<typeof ConfirmMealSchema>;
export type MealItemInput = z.infer<typeof MealItemInputSchema>;
export type RecheckInput = z.infer<typeof RecheckSchema>;
export type CheckinInput = z.infer<typeof CheckinSchema>;
export type CheckinUpdateInput = z.infer<typeof CheckinUpdateSchema>;
export type ParseItemsInput = z.infer<typeof ParseItemsSchema>;
export type DateQuery = z.infer<typeof DateQuerySchema>;
export type TimezoneInput = z.infer<typeof TimezoneSchema>;
export type RelogInput = z.infer<typeof RelogSchema>;
export type GoalOptionInput = z.infer<typeof GoalOptionSchema>;
export type WelcomeBackInput = z.infer<typeof WelcomeBackSchema>;
export type RemindersInput = z.infer<typeof RemindersSchema>;
export type DeleteAccountInput = z.infer<typeof DeleteAccountSchema>;
export type DeleteReason = (typeof DELETE_REASONS)[number];
export type PreferredNameInput = z.infer<typeof PreferredNameSchema>;
export type PhoneCheckQuery = z.infer<typeof PhoneCheckQuerySchema>;
export type WaterAddInput = z.infer<typeof WaterAddSchema>;
export type WaterGlassInput = z.infer<typeof WaterGlassSchema>;
export type ContactMessageInput = z.infer<typeof ContactMessageSchema>;
export type QuickAddInput = z.infer<typeof QuickAddSchema>;
export type LabelScanInput = z.infer<typeof LabelScanSchema>;
export type LabelSaveInput = z.infer<typeof LabelSaveSchema>;
export type EnergyLevel = z.infer<typeof EnergySchema>;
export type WorkoutLogInput = z.infer<typeof WorkoutLogSchema>;
export type LogItemsInput = z.infer<typeof LogItemsSchema>;
export type SavedMealInput = z.infer<typeof SavedMealSchema>;
export type LogSavedMealInput = z.infer<typeof LogSavedMealSchema>;
export type ReminderInput = z.infer<typeof ReminderSchema>;
export type ReminderUpdateInput = z.infer<typeof ReminderUpdateSchema>;
export type ReminderParseInput = z.infer<typeof ReminderParseSchema>;
