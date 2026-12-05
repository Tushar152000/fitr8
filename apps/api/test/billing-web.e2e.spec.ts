import { createHmac, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { checkoutSignature } from "./support/fake-razorpay.js";
import { createTestApp, type TestApp } from "./support/app.js";

/**
 * Website Premium (Razorpay subscriptions, docs/PREMIUM.md): prices from the server, the 30-day
 * trial once, the team's ₹1, Checkout verification, lock when a charge is due, unlock when paid,
 * cancel, the webhook and account deletion. Razorpay is the fake in support/fake-razorpay.ts.
 */
const WEBHOOK_SECRET = "test-razorpay-webhook-secret";
const TEAM = "team.member@test.fitlens";
const DAY = 86_400_000;
type Agent = Awaited<ReturnType<TestApp["signIn"]>>["agent"];

/** Premium bought in the app through Google Play (the fake), sent by the app as it would. */
async function storeBuy(agent: Agent) {
  t.googlePlay.enabled = true;
  const { accountToken } = (await agent.get("/api/billing/store").expect(200)).body;
  const token = t.googlePlay.buy({ accountToken, basePlan: "monthly" });
  await agent
    .post("/api/billing/store/purchase")
    .send({ platform: "android", purchaseToken: token })
    .expect(200);
  return token;
}

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp({
    env: {
      RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
      BILLING_TEAM_EMAILS: `${TEAM};other@test.fitlens`,
    },
  });
  // The test database keeps earlier runs: plans the fake never created, and the team's emails.
  await t.prisma.razorpayPlan.deleteMany();
});
afterAll(() => t.close());
beforeEach(() => {
  t.razorpay.enabled = true;
  t.razorpay.down = false;
  t.googlePlay.reset();
});

/** Checkout finished on Razorpay's side: the subscription is set up (and maybe charged). */
async function checkout(
  agent: Awaited<ReturnType<TestApp["signIn"]>>["agent"],
  period: "month" | "year",
  after: (subId: string) => void,
) {
  const sub = await agent.post("/api/billing/web/subscribe").send({ period }).expect(201);
  after(sub.body.subscriptionId);
  const paymentId = `pay_Check${randomUUID().replace(/-/g, "").slice(0, 10)}`;
  const billing = await agent
    .post("/api/billing/web/verify")
    .send({
      subscriptionId: sub.body.subscriptionId,
      paymentId,
      signature: checkoutSignature(paymentId, sub.body.subscriptionId),
    })
    .expect(200);
  return { sub: sub.body, billing: billing.body };
}

describe("website Premium: access", () => {
  it("needs a session", async () => {
    await t.http().get("/api/billing/web").expect(401);
    await t.http().post("/api/billing/web/subscribe").send({ period: "month" }).expect(401);
    await t.http().post("/api/billing/web/cancel").expect(401);
  });

  it("is closed without Razorpay keys", async () => {
    t.razorpay.enabled = false;
    const { agent } = await t.signIn();
    const offer = await agent.get("/api/billing/web").expect(200);
    expect(offer.body.enabled).toBe(false);
    expect(offer.body.keyId).toBeNull();
    await agent.post("/api/billing/web/subscribe").send({ period: "month" }).expect(503);
  });

  it("turns test purchases off and ignores test Premium once payments are live", async () => {
    const { userId, agent } = await t.signIn();
    t.razorpay.enabled = false;
    await agent.post("/api/billing/test-purchase").send({ period: "month" }).expect(200);
    expect((await agent.get("/api/billing").expect(200)).body.plan).toBe("PRO");

    t.razorpay.enabled = true;
    const billing = await agent.get("/api/billing").expect(200);
    expect(billing.body.testPurchases).toBe(false);
    expect(billing.body.plan).toBe("FREE");
    await agent.post("/api/billing/test-purchase").send({ period: "month" }).expect(404);
    expect(await t.prisma.entitlement.count({ where: { userId, store: "TEST" } })).toBe(1);
  });

  it("validates bodies", async () => {
    const { agent } = await t.signIn();
    await agent.post("/api/billing/web/subscribe").send({ period: "week" }).expect(400);
    await agent
      .post("/api/billing/web/subscribe")
      .send({ period: "month", amountPaise: 1 })
      .expect(201);
    await agent
      .post("/api/billing/web/verify")
      .send({ subscriptionId: "sub_1", paymentId: "x", signature: "y" })
      .expect(400);
  });
});

describe("website Premium: trial, charges and lock", () => {
  it("offers the launch prices and a 30-day trial to a new user; the page can't set the price", async () => {
    const { agent } = await t.signIn();
    const offer = await agent.get("/api/billing/web").expect(200);
    expect(offer.body).toMatchObject({
      enabled: true,
      keyId: "rzp_test_fake",
      team: false,
      trialEligible: true,
      cancellable: false,
      payments: [],
      plans: [
        { period: "month", amountPaise: 18_900, trialDays: 30 },
        { period: "year", amountPaise: 199_900, trialDays: 30 },
      ],
    });
    const sub = await agent
      .post("/api/billing/web/subscribe")
      .send({ period: "year", amountPaise: 100 })
      .expect(201);
    expect(sub.body).toMatchObject({
      period: "year",
      amountPaise: 0,
      trialDays: 30,
      keyId: "rzp_test_fake",
    });
    const created = t.razorpay.subs.get(sub.body.subscriptionId)!;
    const plan = t.razorpay.plans.find((p) => p.id === created.planId)!;
    expect(plan).toMatchObject({ period: "year", amountPaise: 199_900 });
    expect(created.startAt!.getTime()).toBeGreaterThan(Date.now() + 29 * DAY);
  });

  it("creates each Razorpay plan once", async () => {
    const before = t.razorpay.plans.filter((p) => p.amountPaise === 18_900).length;
    for (let i = 0; i < 2; i++) {
      const { agent } = await t.signIn();
      await agent.post("/api/billing/web/subscribe").send({ period: "month" }).expect(201);
    }
    expect(t.razorpay.plans.filter((p) => p.amountPaise === 18_900).length).toBe(
      Math.max(before, 1),
    );
  });

  it("checks Checkout's signature and that the subscription is the caller's", async () => {
    const owner = await t.signIn();
    const other = await t.signIn();
    const sub = await owner.agent
      .post("/api/billing/web/subscribe")
      .send({ period: "month" })
      .expect(201);
    const id = sub.body.subscriptionId;
    const paymentId = "pay_Forged0001";
    await owner.agent
      .post("/api/billing/web/verify")
      .send({ subscriptionId: id, paymentId, signature: "a".repeat(64) })
      .expect(400);
    await other.agent
      .post("/api/billing/web/verify")
      .send({ subscriptionId: id, paymentId, signature: checkoutSignature(paymentId, id) })
      .expect(404);
    // A valid signature alone grants nothing: Razorpay still says "created".
    const ok = await owner.agent
      .post("/api/billing/web/verify")
      .send({ subscriptionId: id, paymentId, signature: checkoutSignature(paymentId, id) })
      .expect(200);
    expect(ok.body.plan).toBe("FREE");
  });

  it("trial → Premium; a failed first charge locks it; paying unlocks it; payments are kept", async () => {
    const { userId, agent } = await t.signIn();
    const { sub, billing } = await checkout(agent, "month", (id) =>
      t.razorpay.update(id, { status: "authenticated" }),
    );
    expect(billing).toMatchObject({
      plan: "PRO",
      store: "RAZORPAY",
      webStatus: "trial",
      willRenew: true,
      period: "month",
    });
    expect(new Date(billing.proUntil).getTime()).toBeGreaterThan(Date.now() + 29 * DAY);
    await agent.post("/api/billing/web/subscribe").send({ period: "year" }).expect(409);

    // Day 31: the first charge fails. Razorpay: pending. Premium locks as soon as it's read.
    await t.prisma.razorpaySubscription.update({
      where: { id: sub.subscriptionId },
      data: { trialEndsAt: new Date(Date.now() - 1000), syncedAt: new Date(Date.now() - DAY) },
    });
    t.razorpay.update(sub.subscriptionId, {
      status: "pending",
      currentEnd: new Date(Date.now() - 1000),
    });
    const due = await agent.get("/api/billing").expect(200);
    expect(due.body).toMatchObject({ plan: "FREE", webStatus: "due", willRenew: false });
    expect((await agent.get("/api/usage").expect(200)).status).toBe(200);

    // Paid (retry or new method): active for a month; the app's refresh shows it at once.
    t.razorpay.update(sub.subscriptionId, {
      status: "active",
      currentStart: new Date(),
      currentEnd: new Date(Date.now() + 30 * DAY),
    });
    const paymentId = t.razorpay.pay(sub.subscriptionId, 18_900);
    const paid = await agent.post("/api/billing/refresh").expect(200);
    expect(paid.body).toMatchObject({ plan: "PRO", webStatus: "active", willRenew: true });
    const offer = await agent.get("/api/billing/web").expect(200);
    expect(offer.body.payments).toEqual([
      { id: paymentId, amountPaise: 18_900, paidAt: expect.any(String), period: "month" },
    ]);
    expect(offer.body.trialEligible).toBe(false);
    expect(await t.prisma.razorpayPayment.count({ where: { userId } })).toBe(1);

    // The paid month runs out with no new payment: locked again (no grace).
    await t.prisma.razorpaySubscription.update({
      where: { id: sub.subscriptionId },
      data: { currentEnd: new Date(Date.now() - 1000), syncedAt: new Date(Date.now() - DAY) },
    });
    t.razorpay.update(sub.subscriptionId, {
      status: "halted",
      currentEnd: new Date(Date.now() - 1000),
    });
    expect((await agent.get("/api/billing").expect(200)).body).toMatchObject({
      plan: "FREE",
      webStatus: "due",
    });

    // Paying again with a new subscription ends the unpaid one first (never charged twice), no trial.
    const again = await agent
      .post("/api/billing/web/subscribe")
      .send({ period: "month" })
      .expect(201);
    expect(again.body).toMatchObject({ amountPaise: 18_900, trialDays: 0 });
    expect(t.razorpay.cancelled).toContainEqual({ id: sub.subscriptionId, atCycleEnd: false });
  });

  it("locks the moment the paid period ends even before Razorpay is asked again", async () => {
    const { agent } = await t.signIn();
    const { sub } = await checkout(agent, "month", (id) => {
      t.razorpay.update(id, { status: "active", currentEnd: new Date(Date.now() + 30 * DAY) });
      t.razorpay.pay(id, 18_900);
    });
    expect((await agent.get("/api/billing").expect(200)).body.plan).toBe("PRO");
    // Razorpay unreachable and the stored period over: Free, never Premium by default.
    await t.prisma.razorpaySubscription.update({
      where: { id: sub.subscriptionId },
      data: { currentEnd: new Date(Date.now() - 1000) },
    });
    await t.prisma.entitlement.update({
      where: {
        userId_source: {
          userId: (
            await t.prisma.razorpaySubscription.findUniqueOrThrow({
              where: { id: sub.subscriptionId },
            })
          ).userId,
          source: "WEB",
        },
      },
      data: { proUntil: new Date(Date.now() - 1000) },
    });
    t.razorpay.down = true;
    expect((await agent.get("/api/billing").expect(200)).body.plan).toBe("FREE");
  });
});

describe("website Premium: cancel and come back", () => {
  it("keeps the paid period, stops renewing, and a new plan starts charging when it ends", async () => {
    const { agent } = await t.signIn();
    const { sub } = await checkout(agent, "month", (id) => {
      // Past the 30-day trial: paid until day 40.
      t.razorpay.update(id, { status: "active", currentEnd: new Date(Date.now() + 40 * DAY) });
      t.razorpay.pay(id, 18_900);
    });
    await t.http().post("/api/billing/web/cancel").expect(401);
    const cancelled = await agent.post("/api/billing/web/cancel").expect(200);
    expect(cancelled.body).toMatchObject({
      plan: "PRO",
      webStatus: "cancelling",
      willRenew: false,
    });
    expect(t.razorpay.cancelled).toContainEqual({ id: sub.subscriptionId, atCycleEnd: true });
    await agent.post("/api/billing/web/cancel").expect(404);
    expect((await agent.get("/api/billing/web").expect(200)).body.cancellable).toBe(false);

    const again = await agent
      .post("/api/billing/web/subscribe")
      .send({ period: "year" })
      .expect(201);
    expect(again.body).toMatchObject({ amountPaise: 0, trialDays: 0 });
    const startAt = t.razorpay.subs.get(again.body.subscriptionId)!.startAt!;
    expect(Math.abs(startAt.getTime() - (Date.now() + 40 * DAY))).toBeLessThan(60_000);
  });

  it("cancelling during the trial keeps the free days", async () => {
    const { agent } = await t.signIn();
    const { sub } = await checkout(agent, "year", (id) =>
      t.razorpay.update(id, { status: "authenticated" }),
    );
    const res = await agent.post("/api/billing/web/cancel").expect(200);
    expect(t.razorpay.cancelled).toContainEqual({ id: sub.subscriptionId, atCycleEnd: false });
    expect(res.body).toMatchObject({ plan: "PRO", webStatus: "cancelling", willRenew: false });
    expect(new Date(res.body.proUntil).getTime()).toBeGreaterThan(Date.now() + 29 * DAY);
  });

  it("deleting the account stops every charge first, and refuses while Razorpay is down", async () => {
    const { userId, agent } = await t.signIn();
    const { sub } = await checkout(agent, "month", (id) => {
      t.razorpay.update(id, { status: "active", currentEnd: new Date(Date.now() + 10 * DAY) });
      t.razorpay.pay(id, 18_900);
    });
    t.razorpay.down = true;
    await agent.delete("/api/account").send({ reasons: [] }).expect(502);
    expect(
      (await t.prisma.user.findUniqueOrThrow({ where: { id: userId } })).deleteAfter,
    ).toBeNull();
    t.razorpay.down = false;
    await agent
      .delete("/api/account")
      .send({ reasons: [] })
      .expect((r) => expect(r.status).toBeLessThan(300));
    expect(t.razorpay.cancelled).toContainEqual({ id: sub.subscriptionId, atCycleEnd: false });
    expect(
      (await t.prisma.razorpaySubscription.findUniqueOrThrow({ where: { id: sub.subscriptionId } }))
        .status,
    ).toBe("cancelled");
  });
});

describe("website and app Premium on one account", () => {
  it("an app purchase never ends website Premium, and the website refuses to charge twice", async () => {
    const { agent } = await t.signIn();
    // Premium bought in the app (Google Play), renewing.
    const token = await storeBuy(agent);
    expect((await agent.get("/api/billing").expect(200)).body).toMatchObject({
      plan: "PRO",
      store: "PLAY_STORE",
    });
    // The website won't sell a second subscription.
    const refused = await agent
      .post("/api/billing/web/subscribe")
      .send({ period: "month" })
      .expect(409);
    expect(refused.body).toMatchObject({
      error: "You already have FITR8 Premium through Google Play.",
      details: { store: "PLAY_STORE" },
    });

    // Cancelled in Google Play (ends in 10 days): the website plan starts charging when it ends.
    const storeEnds = Date.now() + 10 * DAY;
    t.googlePlay.set(token, {
      subscriptionState: "SUBSCRIPTION_STATE_CANCELED",
      line: {
        expiryTime: new Date(storeEnds).toISOString(),
        autoRenewingPlan: { autoRenewEnabled: false },
      },
    });
    await agent.post("/api/billing/refresh").expect(200);
    const sub = await agent.post("/api/billing/web/subscribe").send({ period: "year" }).expect(201);
    expect(sub.body).toMatchObject({ amountPaise: 0, trialDays: 0 });
    const startAt = t.razorpay.subs.get(sub.body.subscriptionId)!.startAt!;
    expect(Math.abs(startAt.getTime() - storeEnds)).toBeLessThan(60_000);
  });

  it("website Premium survives the store saying the app purchase ended", async () => {
    const { userId, agent } = await t.signIn();
    await checkout(agent, "month", (id) => {
      t.razorpay.update(id, { status: "active", currentEnd: new Date(Date.now() + 40 * DAY) });
      t.razorpay.pay(id, 18_900);
    });
    // A store purchase that later expires (refund): only the store's Premium ends.
    const token = await storeBuy(agent);
    t.googlePlay.set(token, { subscriptionState: "SUBSCRIPTION_STATE_EXPIRED" });
    await agent.post("/api/billing/refresh").expect(200);
    const billing = (await agent.get("/api/billing").expect(200)).body;
    expect(billing).toMatchObject({ plan: "PRO", store: "RAZORPAY", webStatus: "active" });
    expect(await t.prisma.entitlement.count({ where: { userId } })).toBe(2);
  });

  it("buying in the app ends a website subscription stuck retrying a failed charge", async () => {
    const { agent } = await t.signIn();
    let subId = "";
    await checkout(agent, "month", (id) => {
      subId = id;
      t.razorpay.update(id, { status: "active", currentEnd: new Date(Date.now() + 30 * DAY) });
      t.razorpay.pay(id, 18_900);
    });
    // The renewal charge fails: Razorpay keeps retrying, Premium is locked.
    t.razorpay.update(subId, { status: "pending", currentEnd: new Date(Date.now() - DAY) });
    expect((await agent.post("/api/billing/refresh").expect(200)).body).toMatchObject({
      plan: "FREE",
      webStatus: "due",
    });
    // Bought in the app instead: the website subscription can never charge later.
    await storeBuy(agent);
    expect(t.razorpay.subs.get(subId)!.status).toBe("cancelled");
    expect((await agent.get("/api/billing").expect(200)).body).toMatchObject({
      plan: "PRO",
      store: "PLAY_STORE",
    });
  });
  it("the website won't charge while an app subscription is retrying a failed payment (no double charge)", async () => {
    const { agent } = await t.signIn();
    const token = await storeBuy(agent);
    const cases = [
      ["ON_HOLD", "is waiting on a payment"],
      ["PAUSED", "is paused"],
    ] as const;
    for (const [state, says] of cases) {
      t.googlePlay.set(token, { subscriptionState: `SUBSCRIPTION_STATE_${state}` });
      expect((await agent.post("/api/billing/refresh").expect(200)).body).toMatchObject({
        plan: "FREE",
        storeStatus: state,
      });
      const refused = await agent
        .post("/api/billing/web/subscribe")
        .send({ period: "month" })
        .expect(409);
      expect(refused.body.error).toContain(says);
      expect(refused.body.details).toEqual({ store: "PLAY_STORE", storeStatus: state });
    }
    // Once the store subscription has really ended, the website sells again.
    t.googlePlay.set(token, { subscriptionState: "SUBSCRIPTION_STATE_EXPIRED" });
    await agent.post("/api/billing/refresh").expect(200);
    await agent.post("/api/billing/web/subscribe").send({ period: "month" }).expect(201);
  });
});

describe("website Premium: the team's ₹1", () => {
  it("charges a verified team account ₹1 at once for any plan, with no trial", async () => {
    const { userId, agent } = await t.signIn();
    await t.prisma.user.updateMany({
      where: { email: { in: [TEAM, "TEAM.member@test.fitlens"] } },
      data: { email: null },
    });
    await t.prisma.user.update({
      where: { id: userId },
      data: { email: `TEAM.member@test.fitlens`, emailVerified: new Date() },
    });
    const offer = await agent.get("/api/billing/web").expect(200);
    expect(offer.body).toMatchObject({
      team: true,
      trialEligible: false,
      plans: [
        { period: "month", amountPaise: 100, trialDays: 0 },
        { period: "year", amountPaise: 100, trialDays: 0 },
      ],
    });
    const sub = await agent.post("/api/billing/web/subscribe").send({ period: "year" }).expect(201);
    expect(sub.body).toMatchObject({ amountPaise: 100, trialDays: 0 });
    const created = t.razorpay.subs.get(sub.body.subscriptionId)!;
    expect(created.startAt).toBeNull();
    expect(t.razorpay.plans.find((p) => p.id === created.planId)).toMatchObject({
      period: "year",
      amountPaise: 100,
    });
  });

  it("never for an unverified email, even a listed one", async () => {
    const { userId, agent } = await t.signIn();
    await t.prisma.user.updateMany({
      where: { email: "other@test.fitlens" },
      data: { email: null },
    });
    await t.prisma.user.update({
      where: { id: userId },
      data: { email: "other@test.fitlens", emailVerified: null },
    });
    const offer = await agent.get("/api/billing/web").expect(200);
    expect(offer.body.team).toBe(false);
    expect(offer.body.plans[0].amountPaise).toBe(18_900);
  });
});

describe("Razorpay webhook", () => {
  const send = (body: string, signature?: string, eventId = randomUUID()) => {
    const req = t
      .http()
      .post("/api/billing/razorpay")
      .set("Content-Type", "application/json")
      .set("X-Razorpay-Event-Id", eventId);
    if (signature) req.set("X-Razorpay-Signature", signature);
    return req.send(body);
  };
  const sign = (body: string) => createHmac("sha256", WEBHOOK_SECRET).update(body).digest("hex");

  it("refuses a missing or wrong signature", async () => {
    const body = JSON.stringify({ event: "subscription.charged", payload: {} });
    await send(body).expect(401);
    await send(body, "0".repeat(64)).expect(401);
    await send(body, sign(body + " ")).expect(401);
  });

  it("re-reads the subscription, records the payment, and handles each event once", async () => {
    const { userId, agent } = await t.signIn();
    const sub = await agent
      .post("/api/billing/web/subscribe")
      .send({ period: "month" })
      .expect(201);
    const id = sub.body.subscriptionId;
    const payId = `pay_Hook${randomUUID().replace(/-/g, "").slice(0, 12)}`;
    t.razorpay.update(id, { status: "active", currentEnd: new Date(Date.now() + 30 * DAY) });
    const body = JSON.stringify({
      event: "subscription.charged",
      payload: {
        subscription: { entity: { id } },
        payment: {
          entity: {
            id: payId,
            amount: 18_900,
            currency: "INR",
            status: "captured",
            method: "upi",
            created_at: Math.floor(Date.now() / 1000),
          },
        },
      },
    });
    const eventId = randomUUID();
    await send(body, sign(body), eventId).expect(200);
    expect((await agent.get("/api/billing").expect(200)).body).toMatchObject({
      plan: "PRO",
      webStatus: "active",
    });
    expect(await t.prisma.razorpayPayment.findUnique({ where: { id: payId } })).toMatchObject({
      userId,
      amountPaise: 18_900,
      method: "upi",
    });

    // Delivered again while Razorpay is down: already handled, so 200 without calling it.
    t.razorpay.down = true;
    await send(body, sign(body), eventId).expect(200);
    // A new event that can't be applied: 502, so Razorpay retries it.
    await send(body, sign(body)).expect(502);
  });

  it("ignores subscriptions that aren't ours", async () => {
    const body = JSON.stringify({
      event: "subscription.activated",
      payload: { subscription: { entity: { id: "sub_NotOurs0001" } } },
    });
    await send(body, sign(body)).expect(200);
  });
});
