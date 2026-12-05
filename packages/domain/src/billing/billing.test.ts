import { describe, expect, it } from "vitest";
import { bestAccess, dailyLimits, isPro, planOf, sourceOfStore } from "./index.js";

const now = new Date("2026-10-14T10:00:00Z");
const ms = (iso: string) => new Date(iso).getTime();
const cfg = { proScans: 10, proCoach: 40 };

describe("isPro / planOf", () => {
  it("is Pro until the access date, or forever with a lifetime purchase", () => {
    expect(isPro(null, now)).toBe(false);
    expect(isPro({ proUntil: new Date("2026-11-14"), lifetime: false }, now)).toBe(true);
    expect(isPro({ proUntil: new Date("2026-10-13"), lifetime: false }, now)).toBe(false);
    expect(isPro({ proUntil: null, lifetime: false }, now)).toBe(false);
    expect(planOf({ proUntil: null, lifetime: true }, now)).toBe("PRO");
  });
});

describe("dailyLimits", () => {
  it("gives Premium every feature with fair-use limits", () => {
    expect(dailyLimits("PRO", cfg)).toEqual({
      scans: 10,
      coach: 40,
      labelScans: true,
      barcode: true,
      reminders: 50,
      workouts: true,
      dataExport: true,
    });
  });
  it("leaves AI, barcode and extra reminders to Premium on the free plan", () => {
    expect(dailyLimits("FREE", cfg)).toEqual({
      scans: 0,
      coach: 0,
      labelScans: false,
      barcode: false,
      reminders: 3,
      workouts: false,
      dataExport: false,
    });
  });
});

describe("sourceOfStore", () => {
  it("maps the website, test purchases and the stores", () => {
    expect(sourceOfStore("RAZORPAY")).toBe("WEB");
    expect(sourceOfStore("TEST")).toBe("TEST");
    expect(sourceOfStore("APP_STORE")).toBe("STORE");
    expect(sourceOfStore("PLAY_STORE")).toBe("STORE");
    expect(sourceOfStore(null)).toBe("STORE");
  });
});

describe("bestAccess", () => {
  const now = new Date("2026-12-05T00:00:00Z");
  const day = (n: number) => new Date(now.getTime() + n * 86_400_000);
  const row = (id: string, proUntil: Date | null, lifetime = false) => ({ id, proUntil, lifetime });

  it("is null without rows", () => {
    expect(bestAccess([], now)).toBeNull();
  });

  it("prefers an active entitlement over an ended one, whatever the order", () => {
    const ended = row("web", day(-1));
    const active = row("store", day(10));
    expect(bestAccess([ended, active], now)?.id).toBe("store");
    expect(bestAccess([active, ended], now)?.id).toBe("store");
  });

  it("prefers lifetime, then the one that lasts longest", () => {
    expect(bestAccess([row("a", day(300)), row("b", null, true)], now)?.id).toBe("b");
    expect(bestAccess([row("a", day(30)), row("b", day(300))], now)?.id).toBe("b");
    expect(bestAccess([row("a", day(300)), row("b", day(30))], now)?.id).toBe("a");
  });

  it("with none active, is the one that ended last", () => {
    expect(bestAccess([row("a", day(-9)), row("b", day(-1)), row("c", null)], now)?.id).toBe("b");
  });

  it("an ended entitlement never makes the user Premium", () => {
    expect(planOf(bestAccess([row("a", day(-1))], now), now)).toBe("FREE");
    expect(planOf(bestAccess([row("a", day(-1)), row("b", day(1))], now), now)).toBe("PRO");
  });
});
