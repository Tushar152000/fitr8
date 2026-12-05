import { describe, expect, it } from "vitest";
import {
  ACCOUNT_TOKEN_RE,
  appleEnvironment,
  appleState,
  googleAccountToken,
  googleEnvironment,
  googleLineItem,
  googleState,
  storePeriod,
  type GoogleSubscription,
} from "./store.js";

const now = new Date("2026-12-06T10:00:00Z");
const ms = (iso: string) => new Date(iso).getTime();
const later = "2027-01-06T10:00:00Z";
const earlier = "2026-12-01T10:00:00Z";

describe("storePeriod", () => {
  it("knows our products and base plans only", () => {
    expect(storePeriod("APP_STORE", "fitr8_pro_monthly")).toBe("month");
    expect(storePeriod("APP_STORE", "fitr8_pro_yearly")).toBe("year");
    expect(storePeriod("APP_STORE", "monthly")).toBeNull();
    expect(storePeriod("PLAY_STORE", "yearly")).toBe("year");
    expect(storePeriod("PLAY_STORE", "fitr8_pro_yearly")).toBeNull();
    expect(storePeriod("PLAY_STORE", null)).toBeNull();
  });
});

describe("appleState", () => {
  const tx = {
    productId: "fitr8_pro_monthly",
    expiresDate: ms(later),
    price: 219_000,
    offerType: undefined,
  };
  const renewing = { autoRenewStatus: 1, autoRenewProductId: "fitr8_pro_monthly" };

  it("active and renewing: Premium until the period ends", () => {
    expect(appleState({ status: 1, transaction: tx, renewal: renewing }, now)).toEqual({
      status: "ACTIVE",
      accessUntil: new Date(later),
      expiresAt: new Date(later),
      willRenew: true,
      trial: false,
      nextPeriod: null,
    });
  });

  it("auto-renew turned off: Premium to the end, no renewal", () => {
    const s = appleState(
      { status: 1, transaction: tx, renewal: { ...renewing, autoRenewStatus: 0 } },
      now,
    );
    expect(s).toMatchObject({ status: "ACTIVE", accessUntil: new Date(later), willRenew: false });
  });

  it("free trial: an introductory FREE_TRIAL offer (or price 0 on older data)", () => {
    const trial = { ...tx, offerType: 1, offerDiscountType: "FREE_TRIAL", price: 0 };
    expect(appleState({ status: 1, transaction: trial, renewal: renewing }, now).trial).toBe(true);
    const old = { ...tx, offerType: 1, price: 0 };
    expect(appleState({ status: 1, transaction: old, renewal: renewing }, now).trial).toBe(true);
    const paidIntro = { ...tx, offerType: 1, offerDiscountType: "PAY_AS_YOU_GO", price: 99_000 };
    expect(appleState({ status: 1, transaction: paidIntro, renewal: renewing }, now).trial).toBe(
      false,
    );
    const promo = { ...tx, offerType: 2, offerDiscountType: "FREE_TRIAL", price: 0 };
    expect(appleState({ status: 1, transaction: promo, renewal: renewing }, now).trial).toBe(false);
  });

  it("a downgrade waits for the renewal: the next period is reported", () => {
    const yearly = { ...tx, productId: "fitr8_pro_yearly" };
    const s = appleState({ status: 1, transaction: yearly, renewal: renewing }, now);
    expect(s.nextPeriod).toBe("month");
    expect(
      appleState({ status: 1, transaction: tx, renewal: renewing }, now).nextPeriod,
    ).toBeNull();
    const foreign = { ...renewing, autoRenewProductId: "someone_else" };
    expect(appleState({ status: 1, transaction: tx, renewal: foreign }, now).nextPeriod).toBeNull();
  });

  it("grace period: Premium stays on until the grace period ends", () => {
    const lapsed = { ...tx, expiresDate: ms(earlier) };
    const grace = {
      ...renewing,
      isInBillingRetryPeriod: true,
      gracePeriodExpiresDate: ms("2026-12-10T00:00:00Z"),
    };
    expect(appleState({ status: 4, transaction: lapsed, renewal: grace }, now)).toMatchObject({
      status: "GRACE",
      accessUntil: new Date("2026-12-10T00:00:00Z"),
      willRenew: true,
      trial: false,
    });
  });

  it("grace period over (status lags): billing retry, no Premium", () => {
    const lapsed = { ...tx, expiresDate: ms("2026-11-01T00:00:00Z") };
    const grace = {
      ...renewing,
      isInBillingRetryPeriod: true,
      gracePeriodExpiresDate: ms(earlier),
    };
    expect(appleState({ status: 4, transaction: lapsed, renewal: grace }, now)).toMatchObject({
      status: "BILLING_RETRY",
      accessUntil: null,
      willRenew: true,
    });
  });

  it("billing retry: no Premium, still trying to charge", () => {
    const lapsed = { ...tx, expiresDate: ms(earlier) };
    const s = appleState(
      { status: 3, transaction: lapsed, renewal: { ...renewing, isInBillingRetryPeriod: true } },
      now,
    );
    expect(s).toMatchObject({ status: "BILLING_RETRY", accessUntil: null, willRenew: true });
  });

  it("expired: no Premium, nothing renews", () => {
    const lapsed = { ...tx, expiresDate: ms(earlier) };
    expect(
      appleState({ status: 2, transaction: lapsed, renewal: { autoRenewStatus: 0 } }, now),
    ).toMatchObject({
      status: "EXPIRED",
      accessUntil: null,
      willRenew: false,
    });
  });

  it("refunded or revoked: Premium ends at once, even mid-period", () => {
    const refunded = { ...tx, revocationDate: ms(earlier) };
    expect(appleState({ status: 1, transaction: refunded, renewal: renewing }, now)).toMatchObject({
      status: "REVOKED",
      accessUntil: null,
      willRenew: false,
    });
    expect(appleState({ status: 5, transaction: tx, renewal: renewing }, now).status).toBe(
      "REVOKED",
    );
  });

  it("status says active but the period is over (clock skew, missed renewal): expired until re-read", () => {
    const lapsed = { ...tx, expiresDate: ms(earlier) };
    expect(appleState({ status: 1, transaction: lapsed, renewal: renewing }, now)).toMatchObject({
      status: "EXPIRED",
      accessUntil: null,
    });
  });

  it("without a status the dates decide", () => {
    expect(appleState({ transaction: tx }, now)).toMatchObject({
      status: "ACTIVE",
      willRenew: true,
    });
    expect(appleState({ transaction: tx, renewal: { autoRenewStatus: 0 } }, now).willRenew).toBe(
      false,
    );
    const lapsed = { ...tx, expiresDate: ms(earlier) };
    expect(appleState({ transaction: lapsed }, now).status).toBe("EXPIRED");
    const retry = { autoRenewStatus: 1, isInBillingRetryPeriod: true };
    expect(appleState({ transaction: lapsed, renewal: retry }, now).status).toBe("BILLING_RETRY");
    const grace = { ...retry, gracePeriodExpiresDate: ms("2026-12-09T00:00:00Z") };
    expect(appleState({ transaction: lapsed, renewal: grace }, now)).toMatchObject({
      status: "GRACE",
      accessUntil: new Date("2026-12-09T00:00:00Z"),
    });
  });

  it("no expiry at all: nothing to grant", () => {
    expect(
      appleState({ status: 1, transaction: { productId: "fitr8_pro_monthly" } }, now).status,
    ).toBe("EXPIRED");
  });
});

describe("googleState", () => {
  const line = {
    productId: "fitr8_pro",
    expiryTime: later,
    latestSuccessfulOrderId: "GPA.1111-2222-3333-44444",
    autoRenewingPlan: { autoRenewEnabled: true },
    offerDetails: { basePlanId: "monthly" },
    offerPhase: { basePrice: {} },
  };
  const sub = (over: Partial<GoogleSubscription> = {}, li: object = {}): GoogleSubscription => ({
    subscriptionState: "SUBSCRIPTION_STATE_ACTIVE",
    acknowledgementState: "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED",
    lineItems: [{ ...line, ...li }],
    ...over,
  });

  it("active and renewing", () => {
    expect(googleState(sub(), {}, now)).toEqual({
      status: "ACTIVE",
      accessUntil: new Date(later),
      expiresAt: new Date(later),
      willRenew: true,
      trial: false,
      nextPeriod: null,
    });
  });

  it("free trial phase", () => {
    expect(googleState(sub({}, { offerPhase: { freeTrial: {} } }), {}, now).trial).toBe(true);
  });

  it("auto-renew off while active, and cancelled: Premium to the end, no renewal", () => {
    const off = sub({}, { autoRenewingPlan: { autoRenewEnabled: false } });
    expect(googleState(off, {}, now)).toMatchObject({ status: "ACTIVE", willRenew: false });
    const cancelled = sub({ subscriptionState: "SUBSCRIPTION_STATE_CANCELED" });
    expect(googleState(cancelled, {}, now)).toMatchObject({
      status: "ACTIVE",
      accessUntil: new Date(later),
      willRenew: false,
    });
    const over = sub({ subscriptionState: "SUBSCRIPTION_STATE_CANCELED" }, { expiryTime: earlier });
    expect(googleState(over, {}, now)).toMatchObject({ status: "EXPIRED", accessUntil: null });
  });

  it("grace period keeps Premium until Google's extended expiry", () => {
    const grace = sub(
      { subscriptionState: "SUBSCRIPTION_STATE_IN_GRACE_PERIOD" },
      { expiryTime: "2026-12-09T00:00:00Z" },
    );
    expect(googleState(grace, {}, now)).toMatchObject({
      status: "GRACE",
      accessUntil: new Date("2026-12-09T00:00:00Z"),
      willRenew: true,
    });
    const lagging = sub(
      { subscriptionState: "SUBSCRIPTION_STATE_IN_GRACE_PERIOD" },
      { expiryTime: earlier },
    );
    expect(googleState(lagging, {}, now)).toMatchObject({
      status: "ON_HOLD",
      accessUntil: null,
      willRenew: true,
    });
  });

  it("account hold, paused and pending: no Premium", () => {
    expect(
      googleState(sub({ subscriptionState: "SUBSCRIPTION_STATE_ON_HOLD" }), {}, now),
    ).toMatchObject({
      status: "ON_HOLD",
      accessUntil: null,
      willRenew: true,
    });
    expect(
      googleState(sub({ subscriptionState: "SUBSCRIPTION_STATE_PAUSED" }), {}, now),
    ).toMatchObject({
      status: "PAUSED",
      accessUntil: null,
      willRenew: true,
    });
    expect(
      googleState(sub({ subscriptionState: "SUBSCRIPTION_STATE_PENDING" }), {}, now),
    ).toMatchObject({
      status: "PENDING",
      accessUntil: null,
      willRenew: false,
    });
  });

  it("expired, a cancelled pending purchase, and unknown future states: no Premium", () => {
    for (const s of [
      "SUBSCRIPTION_STATE_EXPIRED",
      "SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED",
      "SUBSCRIPTION_STATE_SOMETHING_NEW",
      undefined,
    ]) {
      expect(googleState(sub({ subscriptionState: s }), {}, now)).toMatchObject({
        status: "EXPIRED",
        accessUntil: null,
      });
    }
  });

  it("a voided order ends Premium while it is the latest paid order, not after a later renewal", () => {
    const voided = { revokedOrderId: "GPA.1111-2222-3333-44444" };
    expect(googleState(sub(), voided, now)).toMatchObject({
      status: "REVOKED",
      accessUntil: null,
      willRenew: false,
    });
    const renewed = sub({}, { latestSuccessfulOrderId: "GPA.1111-2222-3333-44444..0" });
    expect(googleState(renewed, voided, now).status).toBe("ACTIVE");
  });

  it("replaced by a newer purchase: nothing from this one", () => {
    expect(googleState(sub(), { replaced: true }, now)).toMatchObject({
      status: "REPLACED",
      accessUntil: null,
    });
  });

  it("ignores line items of other products and takes the latest of ours", () => {
    expect(googleState(sub({ lineItems: [{ ...line, productId: "other" }] }), {}, now).status).toBe(
      "EXPIRED",
    );
    const two = sub({
      lineItems: [
        { ...line, expiryTime: earlier },
        { ...line, expiryTime: later, offerDetails: { basePlanId: "yearly" } },
      ],
    });
    expect(googleLineItem(two)?.offerDetails?.basePlanId).toBe("yearly");
    expect(googleState(two, {}, now).accessUntil).toEqual(new Date(later));
    expect(googleState(sub({ lineItems: [] }), {}, now).status).toBe("EXPIRED");
  });

  it("reads the account token, from a resubscribe outside the app too", () => {
    expect(
      googleAccountToken(sub({ externalAccountIdentifiers: { obfuscatedExternalAccountId: "a" } })),
    ).toBe("a");
    const out = sub({
      outOfAppPurchaseContext: {
        expiredExternalAccountIdentifiers: { obfuscatedExternalAccountId: "b" },
      },
    });
    expect(googleAccountToken(out)).toBe("b");
    expect(googleAccountToken(sub())).toBeNull();
  });

  it("environment", () => {
    expect(googleEnvironment(sub({ testPurchase: {} }))).toBe("SANDBOX");
    expect(googleEnvironment(sub())).toBe("PRODUCTION");
    expect(appleEnvironment("Production")).toBe("PRODUCTION");
    expect(appleEnvironment("Sandbox")).toBe("SANDBOX");
    expect(appleEnvironment("Xcode")).toBe("SANDBOX");
  });
});

describe("ACCOUNT_TOKEN_RE", () => {
  it("accepts UUIDs only", () => {
    expect(ACCOUNT_TOKEN_RE.test("3f2b8c1e-7a4d-4e2b-9c1d-0a1b2c3d4e5f")).toBe(true);
    expect(ACCOUNT_TOKEN_RE.test("not-a-uuid")).toBe(false);
    expect(ACCOUNT_TOKEN_RE.test("3f2b8c1e7a4d4e2b9c1d0a1b2c3d4e5f")).toBe(false);
  });
});
