import { describe, expect, it } from "vitest";
import {
  accessFromSubscription,
  accessFromSubscriptions,
  isTeamMember,
  MAX_SUBSCRIPTION_MONTHS,
  SUBSCRIPTION_CYCLES,
  TEAM_PRICE_PAISE,
  trialEligible,
  WEB_TRIAL_DAYS,
  webPrice,
  type SubscriptionState,
} from "./razorpay.js";

const now = new Date("2026-12-02T10:00:00Z");
const day = 86_400_000;
const at = (days: number) => new Date(now.getTime() + days * day);
const sub = (over: Partial<SubscriptionState>): SubscriptionState => ({
  status: "active",
  trialEndsAt: null,
  currentEnd: at(10),
  endedAt: null,
  cancelAtPeriodEnd: false,
  ...over,
});

describe("webPrice", () => {
  it("charges the launch prices, and the team ₹1 for any plan", () => {
    expect(webPrice("month", false)).toBe(18_900);
    expect(webPrice("year", false)).toBe(199_900);
    expect(webPrice("month", true)).toBe(TEAM_PRICE_PAISE);
    expect(webPrice("year", true)).toBe(100);
  });
});

describe("isTeamMember", () => {
  const team = ["Divyam070707@gmail.com", " aman123ktr@gmail.com "];
  it("needs a listed, verified email (case and spaces ignored)", () => {
    expect(isTeamMember({ email: "divyam070707@gmail.com", emailVerified: now }, team)).toBe(true);
    expect(isTeamMember({ email: "AMAN123KTR@gmail.com", emailVerified: now }, team)).toBe(true);
  });
  it("refuses unverified, missing or other emails", () => {
    expect(isTeamMember({ email: "divyam070707@gmail.com", emailVerified: null }, team)).toBe(
      false,
    );
    expect(isTeamMember({ email: null, emailVerified: now }, team)).toBe(false);
    expect(isTeamMember({ email: "someone@gmail.com", emailVerified: now }, team)).toBe(false);
    expect(isTeamMember({ email: "divyam070707@gmail.com.evil", emailVerified: now }, team)).toBe(
      false,
    );
  });
});

describe("trialEligible", () => {
  it("gives a first subscriber the trial", () => {
    expect(trialEligible([], false)).toBe(true);
    expect(trialEligible([{ status: "created" }], false)).toBe(true);
  });
  it("never twice, and never for the team", () => {
    expect(trialEligible([{ status: "cancelled" }], false)).toBe(false);
    expect(trialEligible([{ status: "authenticated" }], false)).toBe(false);
    expect(trialEligible([], true)).toBe(false);
  });
});

describe("accessFromSubscription", () => {
  it("created: nothing yet", () => {
    expect(accessFromSubscription(sub({ status: "created" }), now)).toEqual({
      proUntil: null,
      willRenew: false,
    });
  });
  it("authenticated: the trial, or nothing without one", () => {
    expect(
      accessFromSubscription(sub({ status: "authenticated", trialEndsAt: at(30) }), now),
    ).toEqual({ proUntil: at(30), willRenew: true });
    expect(
      accessFromSubscription(
        sub({ status: "authenticated", trialEndsAt: at(30), cancelAtPeriodEnd: true }),
        now,
      ),
    ).toEqual({ proUntil: at(30), willRenew: false });
    expect(accessFromSubscription(sub({ status: "authenticated" }), now).proUntil).toBeNull();
  });
  it("active: until the paid period ends; renews unless cancelling", () => {
    expect(accessFromSubscription(sub({}), now)).toEqual({ proUntil: at(10), willRenew: true });
    expect(accessFromSubscription(sub({ cancelAtPeriodEnd: true }), now)).toEqual({
      proUntil: at(10),
      willRenew: false,
    });
    expect(accessFromSubscription(sub({ trialEndsAt: at(20) }), now).proUntil).toEqual(at(20));
  });
  it("due and unpaid (pending, halted, paused): locked now", () => {
    for (const status of ["pending", "halted", "paused"]) {
      const a = accessFromSubscription(sub({ status, currentEnd: at(10) }), now);
      expect(a.proUntil).toEqual(now);
      expect(a.willRenew).toBe(false);
      expect(accessFromSubscription(sub({ status, currentEnd: at(-2) }), now).proUntil).toEqual(
        at(-2),
      );
    }
  });
  it("cancelled: keeps what was paid for or the trial, up to when it ended", () => {
    expect(accessFromSubscription(sub({ status: "cancelled" }), now)).toEqual({
      proUntil: at(10),
      willRenew: false,
    });
    expect(
      accessFromSubscription(sub({ status: "cancelled", endedAt: at(-1) }), now).proUntil,
    ).toEqual(at(-1));
    expect(
      accessFromSubscription(
        sub({ status: "cancelled", currentEnd: null, endedAt: now, trialEndsAt: at(25) }),
        now,
      ).proUntil,
    ).toEqual(at(25));
  });
  it("completed / expired: the last paid period", () => {
    expect(accessFromSubscription(sub({ status: "completed", currentEnd: at(-3) }), now)).toEqual({
      proUntil: at(-3),
      willRenew: false,
    });
    expect(
      accessFromSubscription(sub({ status: "expired", currentEnd: null }), now).proUntil,
    ).toBeNull();
  });
  it("unknown statuses grant nothing", () => {
    expect(accessFromSubscription(sub({ status: "weird" }), now).proUntil).toBeNull();
  });
});

describe("accessFromSubscriptions", () => {
  it("the latest end wins; a renewing one wins a tie", () => {
    expect(accessFromSubscriptions([], now)).toEqual({ proUntil: null, willRenew: false });
    expect(
      accessFromSubscriptions(
        [sub({ status: "cancelled", currentEnd: at(5) }), sub({ currentEnd: at(40) })],
        now,
      ),
    ).toEqual({ proUntil: at(40), willRenew: true });
    expect(
      accessFromSubscriptions(
        [sub({ cancelAtPeriodEnd: true }), sub({ status: "created" }), sub({})],
        now,
      ),
    ).toEqual({ proUntil: at(10), willRenew: true });
  });
});

describe("SUBSCRIPTION_CYCLES", () => {
  it("ends well within an autopay mandate's lifetime, trial included", () => {
    const trialMonths = Math.ceil(WEB_TRIAL_DAYS / 28);
    expect(SUBSCRIPTION_CYCLES.month + trialMonths).toBeLessThanOrEqual(MAX_SUBSCRIPTION_MONTHS);
    expect(SUBSCRIPTION_CYCLES.year * 12 + trialMonths).toBeLessThanOrEqual(
      MAX_SUBSCRIPTION_MONTHS,
    );
  });

  it("still renews for years before the user has to subscribe again", () => {
    expect(SUBSCRIPTION_CYCLES.month).toBeGreaterThanOrEqual(36);
    expect(SUBSCRIPTION_CYCLES.year).toBeGreaterThanOrEqual(3);
  });
});
