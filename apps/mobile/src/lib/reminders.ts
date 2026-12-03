import { REMINDER_SCHEDULE, type MealTypeValue } from "@fitr8/contracts";
import { isRunningInExpoGo } from "expo";
import type * as NotificationsModule from "expo-notifications";
import { Platform } from "react-native";
import { planMealReminders } from "./meal-reminder-plan";

/**
 * Where reminders can run. Not on web, and not in Expo Go on Android: since SDK 53 expo-notifications
 * throws there as soon as it's loaded (it registers for push, which Expo Go on Android dropped), and
 * a top-level import would take every screen that touches reminders down with it. Development and
 * store builds have them.
 */
export const remindersAvailable = !(Platform.OS === "web" || (Platform.OS === "android" && isRunningInExpoGo()));

let loaded: typeof NotificationsModule | null | undefined;

/** The module, loaded on first use only where it works; null elsewhere (every caller degrades to a no-op). */
function notifications(): typeof NotificationsModule | null {
  if (!remindersAvailable) return null;
  if (loaded === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- deferred on purpose, see above
      loaded = require("expo-notifications") as typeof NotificationsModule;
    } catch {
      loaded = null;
    }
  }
  return loaded;
}

/**
 * Water reminders as local notifications (no push server).
 * Every 2 hours from 9 am to 9 pm. We schedule the next 7 days as one-off notifications and
 * reschedule whenever water changes, so today's remaining ones drop once the target is reached.
 */
const HOURS = [9, 11, 13, 15, 17, 19, 21];
const DAYS_AHEAD = 7;
const CHANNEL = "reminders";
const PREFIX = "water-";

let configured = false;

/** Call once at startup: show reminders while the app is open, and the Android channel. */
export async function configureNotifications() {
  const Notifications = notifications();
  if (configured || !Notifications) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: "Reminders",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
}

/** Asks once; true when reminders can be shown. */
export async function ensureNotificationPermission(): Promise<boolean> {
  const Notifications = notifications();
  if (!Notifications) return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const asked = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
  return asked.granted;
}

async function cancelWater(Notifications: typeof NotificationsModule) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => n.identifier.startsWith(PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

// Water syncs run one after another (like the routine and custom ones) so two can't interleave
// cancel / schedule. `waterGeneration` moves on at sign-out: a sync already running stops scheduling.
let waterQueue: Promise<unknown> = Promise.resolve();
let waterGeneration = 0;
let waterTimer: ReturnType<typeof setTimeout> | null = null;
/** What the last coalesced sync scheduled, so an unchanged day doesn't reschedule ~50 notifications. */
let lastWaterKey: string | null = null;

/** On sign-out / account delete: the next person on this phone must not get the last user's reminders. */
export async function cancelWaterReminders() {
  waterGeneration++;
  if (waterTimer) clearTimeout(waterTimer);
  waterTimer = null;
  lastWaterKey = null;
  const Notifications = notifications();
  if (Notifications) await (waterQueue = waterQueue.then(() => cancelWater(Notifications)).catch(() => undefined));
}

type WaterSync = {
  enabled: boolean;
  /** What's still to drink today (0 or less = target reached, skip today). */
  leftMl: number;
  /** The account's glass size (ml), for the notification text. */
  glassMl: number;
};

/**
 * Bring scheduled water reminders in line with the setting and today's progress.
 * Returns when the next reminder is due (null when off). Serialized.
 */
export function syncWaterReminders(sync: WaterSync): Promise<Date | null> {
  // A direct sync (Reminders screen, the prompt) may change the schedule: the next coalesced one runs.
  lastWaterKey = null;
  return queueWaterSync(sync);
}

function queueWaterSync({ enabled, leftMl, glassMl }: WaterSync): Promise<Date | null> {
  const generation = waterGeneration;
  const stale = () => generation !== waterGeneration;
  const run = async (): Promise<Date | null> => {
    const Notifications = notifications();
    if (!Notifications || stale()) return null;
    await cancelWater(Notifications);
    if (!enabled || stale() || !(await Notifications.getPermissionsAsync()).granted) return null;

    const now = new Date();
    const glass = `A glass (${glassMl} ml)`;
    let next: Date | null = null;
    for (let day = 0; day < DAYS_AHEAD; day++) {
      if (day === 0 && leftMl <= 0) continue;
      for (const hour of HOURS) {
        const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, hour, 0, 0);
        if (at <= now) continue;
        if (stale()) return null;
        next ??= at;
        const left = day === 0 ? leftMl : null;
        await Notifications.scheduleNotificationAsync({
          identifier: `${PREFIX}${at.toISOString()}`,
          content: {
            title: "Time for some water",
            body:
              left != null
                ? `${glass} now. ${(Math.round(left / 100) / 10).toFixed(1)} L to go today.`
                : `${glass} now keeps you on track for today's target.`,
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
        });
      }
    }
    return next;
  };
  const next = waterQueue.then(run, run);
  waterQueue = next.catch(() => undefined);
  return next;
}

/**
 * The Home water card's sync: coalesced so a burst of "+" taps reschedules once, after the taps
 * settle, and skipped when nothing that changes the schedule moved (same day, setting, amount left,
 * glass). `date` is the water day's date.
 */
export function requestWaterSync(day: WaterSync & { date: string }, delayMs = 1500) {
  if (waterTimer) clearTimeout(waterTimer);
  waterTimer = setTimeout(() => {
    waterTimer = null;
    const key = `${day.date}|${day.enabled}|${Math.max(0, day.leftMl)}|${day.glassMl}`;
    if (key === lastWaterKey) return;
    lastWaterKey = key;
    queueWaterSync(day).catch(() => {
      lastWaterKey = null;
    });
  }, delayMs);
}

/** One notification a few seconds after switching reminders on, so people see they work. */
export async function sendReminderConfirmation(next: Date | null) {
  const Notifications = notifications();
  if (!Notifications) return;
  const when = next
    ? new Intl.DateTimeFormat("en-IN", {
        weekday: next.getDate() === new Date().getDate() ? undefined : "short",
        hour: "numeric",
        minute: "2-digit",
      }).format(next)
    : null;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "Water reminders are on",
      body: when
        ? `Next one at ${when}. We'll stop for the day once you hit your target.`
        : "We'll remind you every 2 hours, 9 am–9 pm.",
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: CHANNEL },
  });
}

/**
 * The built-in meal and weekly weigh-in reminders (Reminders screen switches, `remindMeals` /
 * `remindWeighIn`) at contracts `REMINDER_SCHEDULE`. Meals are one-off notifications for the next 7
 * days (like water) so today's can be dropped once that meal is logged (`planMealReminders`); the
 * weigh-in repeats weekly. Re-planned at launch, on foreground, after a meal is logged today and
 * whenever a switch changes (`useReminderSync` in (tabs)/_layout.tsx). Water has its own schedule.
 */
const MEAL_PREFIX = "meal-";
const WEIGH_IN_PREFIX = "weighin-";

/** One line per meal time (breakfast, lunch, dinner), in REMINDER_SCHEDULE.meals order. */
const MEAL_COPY = [
  { title: "Breakfast time", body: "Snap your breakfast to log it in seconds." },
  { title: "Lunch check-in", body: "Had lunch? Log it while you still remember." },
  { title: "Dinner check-in", body: "Log dinner to close out your day." },
] as const;
const WEIGH_IN_COPY = {
  title: "Weekly weigh-in",
  body: "Step on the scale before breakfast and log it to keep your trend honest.",
  // Tapped: Measurements with the weight field open (`useNotificationLinks`).
  data: { url: "/measurements?add=weightKg" },
};

const hm = (time: string) => {
  const [hour, minute] = time.split(":").map(Number);
  return { hour: hour!, minute: minute! };
};

async function cancelPrefixed(Notifications: typeof NotificationsModule, prefixes: string[]) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => prefixes.some((p) => n.identifier.startsWith(p)))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

let routineQueue: Promise<unknown> = Promise.resolve();

/**
 * Make the phone's meal and weigh-in reminders match the switches: cancel ours, schedule the ones
 * that are on (none without permission). Runs serialized, like the custom reminders.
 */
export function syncRoutineReminders({
  meals,
  weighIn,
  loggedToday,
}: {
  meals: boolean;
  weighIn: boolean;
  /** Meal types already logged today: their reminder is skipped today. */
  loggedToday: readonly MealTypeValue[];
}): Promise<void> {
  const run = async () => {
    const Notifications = notifications();
    if (!Notifications) return;
    await cancelPrefixed(Notifications, [MEAL_PREFIX, WEIGH_IN_PREFIX]);
    if ((!meals && !weighIn) || !(await Notifications.getPermissionsAsync()).granted) return;
    const T = Notifications.SchedulableTriggerInputTypes;
    if (meals) {
      const plan = planMealReminders({ now: new Date(), times: REMINDER_SCHEDULE.meals, loggedToday });
      for (const { slot, at } of plan) {
        await Notifications.scheduleNotificationAsync({
          identifier: `${MEAL_PREFIX}${at.toISOString()}`,
          content: MEAL_COPY[slot] ?? MEAL_COPY[0],
          trigger: { type: T.DATE, date: at, channelId: CHANNEL },
        });
      }
    }
    if (weighIn) {
      const { weekday, time } = REMINDER_SCHEDULE.weighIn;
      await Notifications.scheduleNotificationAsync({
        identifier: `${WEIGH_IN_PREFIX}weekly`,
        content: WEIGH_IN_COPY,
        // REMINDER_SCHEDULE is ISO (1 = Monday … 7 = Sunday); expo-notifications counts 1 = Sunday … 7.
        trigger: { type: T.WEEKLY, weekday: (weekday % 7) + 1, ...hm(time), channelId: CHANNEL },
      });
    }
  };
  const next = routineQueue.then(run, run);
  routineQueue = next.catch(() => undefined);
  return next;
}

/** On sign-out / account delete. */
export async function cancelRoutineReminders() {
  const Notifications = notifications();
  if (Notifications)
    await (routineQueue = routineQueue
      .then(() => cancelPrefixed(Notifications, [MEAL_PREFIX, WEIGH_IN_PREFIX]))
      .catch(() => undefined));
}

/**
 * The user's own reminders (Reminders screen). The server only stores the rules; the phone repeats
 * the fixed ones (`slots`: daily / weekly / monthly on a date) and schedules changing dates such as
 * "the second-last day of the month" as exact one-off times (`upcoming`), re-planned at every launch.
 */
const CUSTOM_PREFIX = "rem-";

export interface CustomReminder {
  id: string;
  title: string;
  description: string | null;
  summary: string;
  enabled: boolean;
  slots: { day: number | null; weekday: number | null; hour: number; minute: number }[];
  /** Wall-clock "YYYY-MM-DDTHH:mm", local to this phone. */
  upcoming: string[];
}

/** "2026-11-29T18:00" → that moment in this phone's local time. */
export function localDate(at: string): Date {
  const [date, time] = at.split("T");
  const [y, mo, d] = date!.split("-").map(Number);
  const [h, mi] = time!.split(":").map(Number);
  return new Date(y!, mo! - 1, d!, h!, mi!);
}

async function cancelCustom(Notifications: typeof NotificationsModule) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => n.identifier.startsWith(CUSTOM_PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

// Syncs run one after another so two quick changes can't interleave cancel/schedule.
let customQueue: Promise<unknown> = Promise.resolve();

/**
 * Make the phone's scheduled reminders match the list: cancel ours, schedule the enabled ones.
 * Returns how many alerts are scheduled (0 without permission or where notifications don't run).
 */
export function syncCustomReminders(reminders: CustomReminder[]): Promise<number> {
  const run = async () => {
    const Notifications = notifications();
    if (!Notifications) return 0;
    await cancelCustom(Notifications);
    if (!(await Notifications.getPermissionsAsync()).granted) return 0;
    const T = Notifications.SchedulableTriggerInputTypes;
    const now = new Date();
    let count = 0;
    for (const r of reminders) {
      if (!r.enabled) continue;
      const content = { title: r.title, body: r.description || r.summary, data: { reminderId: r.id } };
      for (const [i, slot] of r.slots.entries()) {
        const { hour, minute } = slot;
        await Notifications.scheduleNotificationAsync({
          identifier: `${CUSTOM_PREFIX}${r.id}-${i}`,
          content,
          trigger:
            slot.day !== null
              ? { type: T.MONTHLY, day: slot.day, hour, minute, channelId: CHANNEL }
              : slot.weekday !== null
                ? // expo-notifications counts weekdays 1 (Sunday) … 7; ours are 0 (Sunday) … 6.
                  { type: T.WEEKLY, weekday: slot.weekday + 1, hour, minute, channelId: CHANNEL }
                : { type: T.DAILY, hour, minute, channelId: CHANNEL },
        });
        count++;
      }
      for (const at of r.upcoming) {
        const date = localDate(at);
        if (date <= now) continue;
        await Notifications.scheduleNotificationAsync({
          identifier: `${CUSTOM_PREFIX}${r.id}-at-${at}`,
          content,
          trigger: { type: T.DATE, date, channelId: CHANNEL },
        });
        count++;
      }
    }
    return count;
  };
  const next = customQueue.then(run, run);
  customQueue = next.catch(() => undefined);
  return next;
}

/** On sign-out / account delete: the next person on this phone must not get the last user's reminders. */
export async function cancelCustomReminders() {
  const Notifications = notifications();
  if (Notifications) await (customQueue = customQueue.then(() => cancelCustom(Notifications)).catch(() => undefined));
}

/** "granted" | "denied" (ask in Settings) | "undetermined" (we can still ask) | "unavailable". */
export async function notificationStatus(): Promise<"granted" | "denied" | "undetermined" | "unavailable"> {
  const Notifications = notifications();
  if (!Notifications) return "unavailable";
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return "granted";
  return p.canAskAgain ? "undetermined" : "denied";
}

/**
 * Where a tapped notification goes: its `data.url` (an in-app path), e.g. the weekly weigh-in opens
 * `/measurements?add=weightKg`. Handles a tap that launched the app and taps while it runs. Mount
 * once below the signed-in guard.
 */
export function listenForNotificationLinks(open: (url: string) => void): () => void {
  const Notifications = notifications();
  if (!Notifications) return () => {};
  const go = (r: NotificationsModule.NotificationResponse | null) => {
    const url = r?.notification.request.content.data?.url;
    if (typeof url === "string" && url.startsWith("/")) open(url);
  };
  Notifications.getLastNotificationResponseAsync()
    .then((r) => {
      go(r);
      if (r) Notifications.clearLastNotificationResponseAsync().catch(() => {});
    })
    .catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener(go);
  return () => sub.remove();
}

// ── Timed sessions (walk, run, ride, yoga) ──────────────────────────────────

const SESSION_DONE = "fitr8-session-done";
const SESSION_RUNNING = "fitr8-session-running";

type SessionNotice = {
  date: string;
  type: string;
  title: string;
  minutes: number;
  startedAt: number;
  pausedMs: number;
  pausedAt: number | null;
};

// Notices only reopen the day: its timer resumes from the saved session (none saved, e.g. already
// logged, means nothing starts). They never carry start=1, which would begin a new session.
const sessionUrl = (s: Pick<SessionNotice, "date">) => `/training/${s.date}`;

/** Only when the user already allowed notifications: a session never asks for permission itself. */
async function allowed(N: typeof NotificationsModule): Promise<boolean> {
  try {
    return (await N.getPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/**
 * "Your 60-min long walk is done · Tap to log it" at the planned end of a running session
 * (2026-11-28). Re-timed on every start / pause / resume; none while paused or once past the end.
 */
export async function scheduleSessionDone(s: SessionNotice) {
  const N = notifications();
  if (!N || !(await allowed(N))) return;
  await N.cancelScheduledNotificationAsync(SESSION_DONE).catch(() => {});
  if (s.pausedAt) return;
  const endsAt = s.startedAt + s.pausedMs + s.minutes * 60_000;
  const seconds = Math.round((endsAt - Date.now()) / 1000);
  if (seconds < 5) return;
  await N.scheduleNotificationAsync({
    identifier: SESSION_DONE,
    content: {
      title: `Your ${s.minutes}-min ${s.title.toLowerCase()} is done`,
      body: "Nice work. Tap to log it.",
      data: { url: sessionUrl(s) },
    },
    trigger: { type: N.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, channelId: CHANNEL },
  });
}

/** "Long walk in progress · 12 min so far" when the app goes to the background mid-session. */
export async function notifySessionRunning(s: SessionNotice) {
  const N = notifications();
  if (!N || !(await allowed(N))) return;
  const min = Math.floor(Math.max(0, (s.pausedAt ?? Date.now()) - s.startedAt - s.pausedMs) / 60_000);
  await N.scheduleNotificationAsync({
    identifier: SESSION_RUNNING,
    content: {
      title: s.pausedAt ? `${s.title} paused` : `${s.title} in progress`,
      body: `${min} min so far. Tap to ${s.pausedAt ? "resume" : "return"}.`,
      data: { url: sessionUrl(s) },
    },
    trigger: { type: N.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 1, channelId: CHANNEL },
  });
}

/** The session was logged or dropped: no more notices for it. */
export async function cancelSessionNotices() {
  const N = notifications();
  if (!N) return;
  await N.cancelScheduledNotificationAsync(SESSION_DONE).catch(() => {});
  // Also take a delivered "done" out of the tray: tapping it later would start a new session.
  await N.dismissNotificationAsync(SESSION_DONE).catch(() => {});
  await N.dismissNotificationAsync(SESSION_RUNNING).catch(() => {});
}
