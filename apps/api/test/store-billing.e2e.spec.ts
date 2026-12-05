import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, type TestApp } from "./support/app.js";
import { FakePubSub, RTDN_AUDIENCE, RTDN_SERVICE_ACCOUNT } from "./support/fake-pubsub.js";

/**
 * In-app Premium straight from the App Store and Google Play (docs/PREMIUM.md): purchases sent by
 * the app, ownership across FITR8 accounts, the stores' server notifications (Apple signed
 * payloads, Google Pub/Sub push), every subscription state, and re-reads that repair missed
 * notifications. Apple and Google are the fakes in support/; Pub/Sub tokens go through the real
 * verifier with a local key.
 */

const DAY = 86_400_000;
let t: TestApp;
type Agent = Awaited<ReturnType<TestApp["signIn"]>>["agent"];

let pushAuth: string;
beforeAll(async () => {
  t = await createTestApp();
  pushAuth = await t.pubsub.authorization();
});
afterAll(() => t.close());
beforeEach(() => {
  t.appStore.reset();
  t.googlePlay.reset();
  t.appStore.enabled = true;
  t.googlePlay.enabled = true;
});

const token = async (agent: Agent) =>
  (await agent.get("/api/billing/store").expect(200)).body.accountToken as string;
const billing = async (agent: Agent) => (await agent.get("/api/billing").expect(200)).body;
const submitIos = (agent: Agent, signedTransaction: string) =>
  agent.post("/api/billing/store/purchase").send({ platform: "ios", signedTransaction });
const submitAndroid = (agent: Agent, purchaseToken: string) =>
  agent.post("/api/billing/store/purchase").send({ platform: "android", purchaseToken });
const appleNotify = (body: object) => t.http().post("/api/billing/apple").send(body);
const rtdn = (notification: Record<string, unknown>, messageId?: string) =>
  t
    .http()
    .post("/api/billing/google")
    .set("Authorization", pushAuth)
    .send(FakePubSub.body(notification, messageId));
const subNote = (purchaseToken: string, notificationType: number) => ({
  subscriptionNotification: { version: "1.0", notificationType, purchaseToken },
});
/** Makes stored rows look last read long ago, so the next read re-checks the store. */
const age = (userId: string) =>
  t.prisma.storeSubscription.updateMany({
    where: { userId },
    data: {
      checkedAt: new Date(Date.now() - 2 * DAY),
      storeUpdatedAt: new Date(Date.now() - 2 * DAY),
    },
  });

describe("GET /billing/store", () => {
  it("needs a session, says which stores are on, and gives one stable UUID per account", async () => {
    await t.http().get("/api/billing/store").expect(401);
    const { agent } = await t.signIn();
    const other = await t.signIn();
    t.googlePlay.enabled = false;
    const a = (await agent.get("/api/billing/store").expect(200)).body;
    expect(a).toMatchObject({ ios: true, android: false });
    expect(a.accountToken).toMatch(/^[0-9a-f-]{36}$/);
    // Concurrent first reads agree on one token; it never changes.
    const [b, c] = await Promise.all([token(agent), token(agent)]);
    expect(b).toBe(a.accountToken);
    expect(c).toBe(a.accountToken);
    expect(await token(other.agent)).not.toBe(a.accountToken);
  });
});

describe("POST /billing/store/purchase: checks", () => {
  it("needs a session and a valid body", async () => {
    await t
      .http()
      .post("/api/billing/store/purchase")
      .send({ platform: "ios", signedTransaction: "a.b.c" })
      .expect(401);
    const { agent } = await t.signIn();
    await agent.post("/api/billing/store/purchase").send({ platform: "web" }).expect(400);
    await agent
      .post("/api/billing/store/purchase")
      .send({ platform: "ios", signedTransaction: "not a jws" })
      .expect(400);
    await agent
      .post("/api/billing/store/purchase")
      .send({ platform: "android", purchaseToken: "short" })
      .expect(400);
  });

  it("is 503 while the store isn't connected, so the app never sells then", async () => {
    const { agent } = await t.signIn();
    t.appStore.enabled = false;
    t.googlePlay.enabled = false;
    const { jws } = t.appStore.buy();
    await submitIos(agent, jws).expect(503);
    await submitAndroid(agent, t.googlePlay.buy()).expect(503);
  });

  it("refuses forged data, other products and purchases the store doesn't know (422)", async () => {
    const { agent } = await t.signIn();
    const { jws } = t.appStore.buy();
    const forged = `${jws.split(".").slice(0, 2).join(".")}.forged`;
    await submitIos(agent, forged).expect(422);
    await submitIos(agent, t.appStore.buy({ productId: "someone_elses_product" }).jws).expect(422);
    // Signed for Production, but Apple's Production API doesn't know it (wrong environment).
    const prod = t.appStore.buy();
    t.appStore.set(prod.originalTransactionId, { transaction: { environment: "PRODUCTION" } });
    await submitIos(agent, t.appStore.transaction(prod.originalTransactionId)).expect(422);
    await submitAndroid(agent, "tok.unknown-to-google-0000").expect(422);
    expect((await billing(agent)).plan).toBe("FREE");
  });

  it("is 503 (not an error that invites paying again) when the store is down, and works on retry", async () => {
    const { agent } = await t.signIn();
    const { jws } = t.appStore.buy({ accountToken: await token(agent) });
    t.appStore.down = true;
    const res = await submitIos(agent, jws).expect(503);
    expect(res.body.error).toMatch(/safe/);
    t.appStore.down = false;
    await submitIos(agent, jws).expect(200);
    expect((await billing(agent)).plan).toBe("PRO");
  });
});

describe("App Store", () => {
  it("a trial purchase gives Premium at once; sending it again changes nothing", async () => {
    const { userId, agent } = await t.signIn();
    const { jws, originalTransactionId } = t.appStore.buy({
      accountToken: await token(agent),
      trial: true,
    });
    const res = await submitIos(agent, jws).expect(200);
    expect(res.body.status).toBe("ACTIVE");
    expect(res.body.billing).toMatchObject({
      plan: "PRO",
      store: "APP_STORE",
      storeStatus: "ACTIVE",
      period: "year",
      willRenew: true,
      testPurchases: false,
    });
    await submitIos(agent, jws).expect(200);
    const rows = await t.prisma.storeSubscription.findMany({ where: { userId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      externalId: originalTransactionId,
      trial: true,
      environment: "SANDBOX",
    });
    const ent = await t.prisma.entitlement.findUnique({
      where: { userId_source: { userId, source: "STORE" } },
    });
    expect(ent).toMatchObject({ periodType: "TRIAL", productId: "fitr8_pro_yearly" });
  });

  it("one Apple ID's subscription unlocks one FITR8 account: restoring on another account is 409", async () => {
    const owner = await t.signIn();
    const other = await t.signIn();
    const { jws, originalTransactionId } = t.appStore.buy({
      accountToken: await token(owner.agent),
    });
    await submitIos(owner.agent, jws).expect(200);
    const res = await submitIos(other.agent, t.appStore.transaction(originalTransactionId)).expect(
      409,
    );
    expect(res.body.details).toEqual({ reason: "store_owned_elsewhere" });
    expect((await billing(owner.agent)).plan).toBe("PRO");
    expect((await billing(other.agent)).plan).toBe("FREE");
  });

  it("a purchase without our token (offer code, bought outside the app) goes to the first account that sends it", async () => {
    const first = await t.signIn();
    const second = await t.signIn();
    const { jws } = t.appStore.buy({ accountToken: null });
    await submitIos(first.agent, jws).expect(200);
    await submitIos(second.agent, jws).expect(409);
    expect((await billing(first.agent)).plan).toBe("PRO");
  });

  it("resubscribing after it ended, from another FITR8 account, moves it to the account that paid", async () => {
    const a = await t.signIn();
    const b = await t.signIn();
    const sub = t.appStore.buy({ accountToken: await token(a.agent) });
    await submitIos(a.agent, sub.jws).expect(200);
    t.appStore.set(sub.originalTransactionId, {
      status: 2,
      transaction: { expiresDate: Date.now() - DAY },
      renewal: { autoRenewStatus: 0 },
    });
    await appleNotify(t.appStore.notify("EXPIRED", sub.originalTransactionId)).expect(200);
    expect((await billing(a.agent)).plan).toBe("FREE");

    const again = t.appStore.buy({
      originalTransactionId: sub.originalTransactionId,
      accountToken: await token(b.agent),
    });
    await submitIos(b.agent, again.jws).expect(200);
    expect((await billing(b.agent)).plan).toBe("PRO");
    expect((await billing(a.agent)).plan).toBe("FREE");
    expect(await t.prisma.entitlement.count({ where: { userId: a.userId, source: "STORE" } })).toBe(
      0,
    );
  });

  it("an erased account frees its subscription for a new account", async () => {
    const a = await t.signIn();
    const b = await t.signIn();
    const sub = t.appStore.buy({ accountToken: await token(a.agent) });
    await submitIos(a.agent, sub.jws).expect(200);
    await t.prisma.user.delete({ where: { id: a.userId } });
    const row = await t.prisma.storeSubscription.findFirstOrThrow({
      where: { externalId: sub.originalTransactionId },
    });
    expect(row.userId).toBeNull();
    await submitIos(b.agent, t.appStore.transaction(sub.originalTransactionId)).expect(200);
    expect((await billing(b.agent)).plan).toBe("PRO");
  });

  it("a closed account (deletion requested) frees its subscriptions at once, both stores", async () => {
    const a = await t.signIn();
    const b = await t.signIn();
    const apple = t.appStore.buy({ accountToken: await token(a.agent) });
    await submitIos(a.agent, apple.jws).expect(200);
    const play = t.googlePlay.buy({ accountToken: await token(a.agent) });
    await submitAndroid(a.agent, play).expect(200);
    // Before closing, another account can't take them.
    await submitIos(b.agent, t.appStore.transaction(apple.originalTransactionId)).expect(409);

    await a.agent
      .delete("/api/account")
      .send({ reasons: [] })
      .expect((r) => expect(r.status).toBeLessThan(300));
    // Same Apple ID / Google account on a new FITR8 account: restored there, inside the 30 days.
    await submitIos(b.agent, t.appStore.transaction(apple.originalTransactionId)).expect(200);
    await submitAndroid(b.agent, play).expect(200);
    expect(await billing(b.agent)).toMatchObject({ plan: "PRO" });
    const rows = await t.prisma.storeSubscription.findMany({
      where: { externalId: { in: [apple.originalTransactionId, play] } },
    });
    expect(rows.map((r) => r.userId)).toEqual([b.userId, b.userId]);
    expect(await t.prisma.entitlement.count({ where: { userId: a.userId, source: "STORE" } })).toBe(
      0,
    );
    // A store notification afterwards keeps it with the new account (the token names a closed one).
    t.appStore.set(apple.originalTransactionId, { status: 1 });
    await appleNotify(t.appStore.notify("DID_RENEW", apple.originalTransactionId)).expect(200);
    expect(
      (
        await t.prisma.storeSubscription.findFirstOrThrow({
          where: { externalId: apple.originalTransactionId },
        })
      ).userId,
    ).toBe(b.userId);
  });

  it("a closed account nobody else claims keeps its rows (support can reopen it within 30 days)", async () => {
    const a = await t.signIn();
    const sub = t.appStore.buy({ accountToken: await token(a.agent) });
    await submitIos(a.agent, sub.jws).expect(200);
    await t.prisma.user.update({
      where: { id: a.userId },
      data: { deleteAfter: new Date(Date.now() + 30 * DAY) },
    });
    await appleNotify(t.appStore.notify("DID_RENEW", sub.originalTransactionId)).expect(200);
    expect(
      (
        await t.prisma.storeSubscription.findFirstOrThrow({
          where: { externalId: sub.originalTransactionId },
        })
      ).userId,
    ).toBe(a.userId);
  });

  it("a refund whose notification never came shows within hours: rows older than 3h are swept", async () => {
    const { userId, agent } = await t.signIn();
    const sub = t.appStore.buy({ accountToken: await token(agent), days: 30 });
    await submitIos(agent, sub.jws).expect(200);
    t.appStore.set(sub.originalTransactionId, {
      status: 5,
      transaction: { revocationDate: Date.now() - 1000 },
    });
    const { StoreBillingService } = await import("../src/modules/billing/store-billing.service.js");
    const sweep = () => t.app.get(StoreBillingService).sweep();
    // Read 2 hours ago: not due yet.
    const ago = (h: number) =>
      t.prisma.storeSubscription.updateMany({
        where: { userId },
        data: { checkedAt: new Date(Date.now() - h * 3_600_000) },
      });
    await ago(2);
    await sweep();
    expect((await t.prisma.storeSubscription.findFirstOrThrow({ where: { userId } })).status).toBe(
      "ACTIVE",
    );
    await ago(4);
    await sweep();
    expect((await t.prisma.storeSubscription.findFirstOrThrow({ where: { userId } })).status).toBe(
      "REVOKED",
    );
    expect((await billing(agent)).plan).toBe("FREE");
  });

  describe("server notifications", () => {
    it("are refused when not configured, malformed or forged", async () => {
      t.appStore.enabled = false;
      await appleNotify({ signedPayload: "x".repeat(40) }).expect(503);
      t.appStore.enabled = true;
      await appleNotify({}).expect(400);
      const { signedPayload } = t.appStore.notify("TEST", null);
      await appleNotify({ signedPayload: signedPayload.replace(/fake-apple$/, "forged") }).expect(
        401,
      );
      await appleNotify(t.appStore.notify("TEST", null)).expect(200);
    });

    it("follow a subscription through renewal, auto-renew off/on, grace, billing retry, recovery, refund, reversal and expiry", async () => {
      const { agent } = await t.signIn();
      const sub = t.appStore.buy({
        productId: "fitr8_pro_monthly",
        accountToken: await token(agent),
      });
      const id = sub.originalTransactionId;
      await submitIos(agent, sub.jws).expect(200);
      const send = (type: string, subtype?: string) =>
        appleNotify(t.appStore.notify(type, id, { subtype })).expect(200);

      // Renewed for another month.
      const next = Date.now() + 60 * DAY;
      t.appStore.set(id, { transaction: { expiresDate: next } });
      await send("DID_RENEW");
      expect(new Date((await billing(agent)).proUntil).getTime()).toBe(next);

      // Auto-renew turned off in Settings, then back on.
      t.appStore.set(id, { renewal: { autoRenewStatus: 0 } });
      await send("DID_CHANGE_RENEWAL_STATUS", "AUTO_RENEW_DISABLED");
      expect(await billing(agent)).toMatchObject({ plan: "PRO", willRenew: false });
      t.appStore.set(id, { renewal: { autoRenewStatus: 1 } });
      await send("DID_CHANGE_RENEWAL_STATUS", "AUTO_RENEW_ENABLED");
      expect((await billing(agent)).willRenew).toBe(true);

      // The renewal charge fails: grace period keeps Premium.
      t.appStore.set(id, {
        status: 4,
        transaction: { expiresDate: Date.now() - DAY },
        renewal: { isInBillingRetryPeriod: true, gracePeriodExpiresDate: Date.now() + 5 * DAY },
      });
      await send("DID_FAIL_TO_RENEW", "GRACE_PERIOD");
      expect(await billing(agent)).toMatchObject({
        plan: "PRO",
        storeStatus: "GRACE",
        willRenew: true,
      });

      // Grace over, still failing: Premium off while Apple retries.
      t.appStore.set(id, { status: 3, renewal: { gracePeriodExpiresDate: Date.now() - DAY } });
      await send("GRACE_PERIOD_EXPIRED");
      expect(await billing(agent)).toMatchObject({ plan: "FREE", storeStatus: "BILLING_RETRY" });

      // The charge goes through: Premium back.
      t.appStore.set(id, {
        status: 1,
        transaction: { expiresDate: Date.now() + 30 * DAY },
        renewal: { isInBillingRetryPeriod: false },
      });
      await send("DID_RENEW", "BILLING_RECOVERY");
      expect(await billing(agent)).toMatchObject({ plan: "PRO", storeStatus: "ACTIVE" });

      // Refunded: Premium ends at once; the refund reversed: back.
      t.appStore.set(id, { transaction: { revocationDate: Date.now() } });
      await send("REFUND");
      expect(await billing(agent)).toMatchObject({ plan: "FREE", storeStatus: "REVOKED" });
      t.appStore.set(id, { transaction: { revocationDate: undefined } });
      await send("REFUND_REVERSED");
      expect((await billing(agent)).plan).toBe("PRO");

      // Expired.
      t.appStore.set(id, {
        status: 2,
        transaction: { expiresDate: Date.now() - 1000 },
        renewal: { autoRenewStatus: 0 },
      });
      await send("EXPIRED", "VOLUNTARY");
      expect(await billing(agent)).toMatchObject({
        plan: "FREE",
        storeStatus: "EXPIRED",
        willRenew: false,
      });
    });

    it("a downgrade waits for the renewal; an upgrade shows at once", async () => {
      const { userId, agent } = await t.signIn();
      const sub = t.appStore.buy({
        productId: "fitr8_pro_yearly",
        accountToken: await token(agent),
      });
      await submitIos(agent, sub.jws).expect(200);
      t.appStore.set(sub.originalTransactionId, {
        renewal: { autoRenewProductId: "fitr8_pro_monthly" },
      });
      await appleNotify(
        t.appStore.notify("DID_CHANGE_RENEWAL_PREF", sub.originalTransactionId, {
          subtype: "DOWNGRADE",
        }),
      ).expect(200);
      expect((await billing(agent)).period).toBe("year");
      expect(
        (await t.prisma.storeSubscription.findFirstOrThrow({ where: { userId } })).nextPeriod,
      ).toBe("month");

      const m = t.appStore.buy({
        productId: "fitr8_pro_monthly",
        accountToken: await token(agent),
      });
      await submitIos(agent, m.jws).expect(200);
      t.appStore.set(m.originalTransactionId, {
        transaction: { productId: "fitr8_pro_yearly" },
        renewal: { autoRenewProductId: "fitr8_pro_yearly" },
      });
      await appleNotify(
        t.appStore.notify("DID_CHANGE_RENEWAL_PREF", m.originalTransactionId, {
          subtype: "UPGRADE",
        }),
      ).expect(200);
      const row = await t.prisma.storeSubscription.findFirstOrThrow({
        where: { externalId: m.originalTransactionId },
      });
      expect(row).toMatchObject({ period: "year", nextPeriod: null });
    });

    it("are handled once per delivery id, and a purchase the app never sent still reaches its account", async () => {
      const { agent } = await t.signIn();
      // Bought on the phone, but the app never reached us (closed, offline).
      const sub = t.appStore.buy({ accountToken: await token(agent) });
      const note = t.appStore.notify("SUBSCRIBED", sub.originalTransactionId, {
        subtype: "INITIAL_BUY",
      });
      await appleNotify(note).expect(200);
      expect((await billing(agent)).plan).toBe("PRO");
      const calls = t.appStore.statusCalls.length;
      await appleNotify(note).expect(200);
      expect(t.appStore.statusCalls.length).toBe(calls);
    });

    it("answer 503 when Apple can't be read, so Apple delivers again; the retry is applied", async () => {
      const { agent } = await t.signIn();
      const sub = t.appStore.buy({ accountToken: await token(agent) });
      const note = t.appStore.notify("SUBSCRIBED", sub.originalTransactionId);
      t.appStore.down = true;
      await appleNotify(note).expect(503);
      t.appStore.down = false;
      await appleNotify(note).expect(200);
      expect((await billing(agent)).plan).toBe("PRO");
    });
  });

  it("a missed renewal is picked up when the app opens; a missed expiry by the hourly sweep", async () => {
    const { userId, agent } = await t.signIn();
    const sub = t.appStore.buy({ accountToken: await token(agent), days: 30 });
    await submitIos(agent, sub.jws).expect(200);

    // The period ended and the renewal notification never came.
    await t.prisma.storeSubscription.updateMany({
      where: { userId },
      data: { accessUntil: new Date(Date.now() - 1000) },
    });
    await t.prisma.entitlement.updateMany({
      where: { userId, source: "STORE" },
      data: { proUntil: new Date(Date.now() - 1000) },
    });
    await age(userId);
    expect((await billing(agent)).plan).toBe("PRO");

    // Expired at Apple, no notification: the worker's sweep finds it.
    t.appStore.set(sub.originalTransactionId, {
      status: 2,
      transaction: { expiresDate: Date.now() - 1000 },
    });
    await age(userId);
    const { StoreBillingService } = await import("../src/modules/billing/store-billing.service.js");
    const result = await t.app.get(StoreBillingService).sweep();
    expect(result.checked).toBeGreaterThanOrEqual(1);
    expect((await t.prisma.storeSubscription.findFirstOrThrow({ where: { userId } })).status).toBe(
      "EXPIRED",
    );
  });

  it("an older, slower read never overwrites a newer state", async () => {
    const { userId, agent } = await t.signIn();
    const sub = t.appStore.buy({ accountToken: await token(agent) });
    await submitIos(agent, sub.jws).expect(200);
    // A newer state is already stored (from a read that started after the next one).
    await t.prisma.storeSubscription.updateMany({
      where: { userId },
      data: { storeUpdatedAt: new Date(Date.now() + 60_000), status: "EXPIRED", accessUntil: null },
    });
    await appleNotify(t.appStore.notify("DID_RENEW", sub.originalTransactionId)).expect(200);
    expect((await t.prisma.storeSubscription.findFirstOrThrow({ where: { userId } })).status).toBe(
      "EXPIRED",
    );
  });
});

describe("Google Play", () => {
  it("a purchase gives Premium and is acknowledged exactly once", async () => {
    const { userId, agent } = await t.signIn();
    const purchase = t.googlePlay.buy({
      accountToken: await token(agent),
      basePlan: "monthly",
      trial: true,
    });
    const res = await submitAndroid(agent, purchase).expect(200);
    expect(res.body).toMatchObject({
      status: "ACTIVE",
      billing: {
        plan: "PRO",
        store: "PLAY_STORE",
        period: "month",
        storeStatus: "ACTIVE",
        willRenew: true,
      },
    });
    await submitAndroid(agent, purchase).expect(200);
    await rtdn(subNote(purchase, 4)).expect(200);
    expect(t.googlePlay.acknowledged).toEqual([purchase]);
    expect(await t.prisma.storeSubscription.findFirstOrThrow({ where: { userId } })).toMatchObject({
      acknowledged: true,
      trial: true,
    });
  });

  it("a pending payment gives nothing and isn't acknowledged until it goes through", async () => {
    const { agent } = await t.signIn();
    const purchase = t.googlePlay.buy({ accountToken: await token(agent), pending: true });
    const res = await submitAndroid(agent, purchase).expect(200);
    expect(res.body).toMatchObject({
      status: "PENDING",
      billing: { plan: "FREE", storeStatus: "PENDING" },
    });
    expect(t.googlePlay.acknowledged).toEqual([]);
    t.googlePlay.set(purchase, { subscriptionState: "SUBSCRIPTION_STATE_ACTIVE" });
    await rtdn(subNote(purchase, 4)).expect(200);
    expect((await billing(agent)).plan).toBe("PRO");
    expect(t.googlePlay.acknowledged).toEqual([purchase]);
  });

  it("a pending payment that never completes ends", async () => {
    const { agent } = await t.signIn();
    const purchase = t.googlePlay.buy({ accountToken: await token(agent), pending: true });
    await submitAndroid(agent, purchase).expect(200);
    t.googlePlay.set(purchase, {
      subscriptionState: "SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED",
    });
    await rtdn(subNote(purchase, 20)).expect(200);
    expect(await billing(agent)).toMatchObject({ plan: "FREE", storeStatus: "EXPIRED" });
  });

  it("follows grace period, account hold, recovery, pause, resume, cancel and expiry", async () => {
    const { agent } = await t.signIn();
    const p = t.googlePlay.buy({ accountToken: await token(agent) });
    await submitAndroid(agent, p).expect(200);
    const step = async (state: string, type: number, line: object = {}) => {
      t.googlePlay.set(p, { subscriptionState: `SUBSCRIPTION_STATE_${state}`, line });
      await rtdn(subNote(p, type)).expect(200);
      return billing(agent);
    };
    expect(
      await step("IN_GRACE_PERIOD", 6, {
        expiryTime: new Date(Date.now() + 3 * DAY).toISOString(),
      }),
    ).toMatchObject({
      plan: "PRO",
      storeStatus: "GRACE",
    });
    expect(await step("ON_HOLD", 5)).toMatchObject({ plan: "FREE", storeStatus: "ON_HOLD" });
    expect(
      await step("ACTIVE", 1, { expiryTime: new Date(Date.now() + 30 * DAY).toISOString() }),
    ).toMatchObject({
      plan: "PRO",
      storeStatus: "ACTIVE",
    });
    expect(await step("PAUSED", 10)).toMatchObject({ plan: "FREE", storeStatus: "PAUSED" });
    expect(await step("ACTIVE", 7)).toMatchObject({ plan: "PRO" });
    expect(
      await step("CANCELED", 3, { autoRenewingPlan: { autoRenewEnabled: false } }),
    ).toMatchObject({ plan: "PRO", willRenew: false });
    expect(await step("EXPIRED", 13)).toMatchObject({ plan: "FREE", storeStatus: "EXPIRED" });
  });

  it("a plan change (new token linked to the old one) keeps the owner and retires the old purchase", async () => {
    const { userId, agent } = await t.signIn();
    const yearly = t.googlePlay.buy({ accountToken: await token(agent), basePlan: "yearly" });
    await submitAndroid(agent, yearly).expect(200);
    // Switched to monthly in Google Play's subscription page: a new token, no account id on it.
    const monthly = t.googlePlay.buy({
      accountToken: null,
      basePlan: "monthly",
      linkedPurchaseToken: yearly,
    });
    t.googlePlay.set(yearly, { subscriptionState: "SUBSCRIPTION_STATE_EXPIRED" });
    await rtdn(subNote(monthly, 4)).expect(200);
    expect(await billing(agent)).toMatchObject({ plan: "PRO", period: "month" });
    const old = await t.prisma.storeSubscription.findFirstOrThrow({
      where: { externalId: yearly },
    });
    expect(old).toMatchObject({ status: "REPLACED", accessUntil: null, userId });

    // A late notification for the old token (even if Google still said active) gives nothing.
    t.googlePlay.set(yearly, { subscriptionState: "SUBSCRIPTION_STATE_ACTIVE" });
    await rtdn(subNote(yearly, 2)).expect(200);
    expect(
      (await t.prisma.storeSubscription.findFirstOrThrow({ where: { externalId: yearly } })).status,
    ).toBe("REPLACED");
    expect(t.googlePlay.acknowledged).toContain(monthly);
  });

  it("a voided order (refund, chargeback) ends Premium, from the notification or the sweep", async () => {
    const a = await t.signIn();
    const pa = t.googlePlay.buy({ accountToken: await token(a.agent) });
    await submitAndroid(a.agent, pa).expect(200);
    const order = t.googlePlay.get(pa)!.lineItems![0]!.latestSuccessfulOrderId!;
    await rtdn({
      voidedPurchaseNotification: {
        purchaseToken: pa,
        orderId: order,
        productType: 1,
        refundType: 1,
      },
    }).expect(200);
    expect(await billing(a.agent)).toMatchObject({ plan: "FREE", storeStatus: "REVOKED" });

    const b = await t.signIn();
    const pb = t.googlePlay.buy({ accountToken: await token(b.agent) });
    await submitAndroid(b.agent, pb).expect(200);
    t.googlePlay.voided = [
      { purchaseToken: pb, orderId: t.googlePlay.get(pb)!.lineItems![0]!.latestSuccessfulOrderId! },
    ];
    const { StoreBillingService } = await import("../src/modules/billing/store-billing.service.js");
    expect((await t.app.get(StoreBillingService).sweep()).voided).toBe(1);
    expect((await billing(b.agent)).plan).toBe("FREE");
    // Seen again in the next sweep: nothing more to do.
    expect((await t.app.get(StoreBillingService).sweep()).voided).toBe(0);
  });

  it("a purchase made on another FITR8 account is 409; a resubscribe outside the app reaches its account", async () => {
    const a = await t.signIn();
    const b = await t.signIn();
    const pa = t.googlePlay.buy({ accountToken: await token(a.agent) });
    await submitAndroid(a.agent, pa).expect(200);
    await submitAndroid(b.agent, pa).expect(409);

    // Resubscribed from the Play Store after it expired: Google names the old account.
    const again = t.googlePlay.buy({ accountToken: null });
    t.googlePlay.set(again, {
      outOfAppPurchaseContext: {
        expiredExternalAccountIdentifiers: { obfuscatedExternalAccountId: await token(b.agent) },
      },
    });
    await rtdn(subNote(again, 4)).expect(200);
    expect((await billing(b.agent)).plan).toBe("PRO");
  });

  it("an acknowledgement that failed is retried on the next read", async () => {
    const { userId, agent } = await t.signIn();
    const p = t.googlePlay.buy({ accountToken: await token(agent) });
    const original = t.googlePlay.acknowledge.bind(t.googlePlay);
    t.googlePlay.acknowledge = async () => {
      throw new Error("Google 500");
    };
    await submitAndroid(agent, p).expect(200);
    expect(
      (await t.prisma.storeSubscription.findFirstOrThrow({ where: { userId } })).acknowledged,
    ).toBe(false);
    t.googlePlay.acknowledge = original;
    await age(userId);
    await billing(agent);
    // GET /billing waits a little for the re-read; give the background part a moment.
    await new Promise((r) => setTimeout(r, 50));
    expect(t.googlePlay.acknowledged).toEqual([p]);
  });

  describe("real-time notifications (Pub/Sub push)", () => {
    it("need Google's signed token for our audience and service account", async () => {
      const body = FakePubSub.body({ testNotification: { version: "1.0" } });
      await t.http().post("/api/billing/google").send(body).expect(401);
      const bad = [
        await t.pubsub.authorization({ aud: "https://elsewhere.example/push" }),
        await t.pubsub.authorization({ email: "attacker@evil.iam.gserviceaccount.com" }),
        await t.pubsub.authorization({ email_verified: false }),
        await t.pubsub.authorization({ iss: "https://evil.example" }),
        await t.pubsub.authorization({ exp: Math.floor(Date.now() / 1000) - 60 }),
        "Bearer not.a.jwt",
      ];
      for (const auth of bad) {
        await t
          .http()
          .post("/api/billing/google")
          .set("Authorization", auth)
          .send(body)
          .expect(401);
      }
      expect(RTDN_AUDIENCE).toContain("/api/billing/google");
      expect(RTDN_SERVICE_ACCOUNT).toContain("@");
      await rtdn({ testNotification: { version: "1.0" } }).expect(200);
    });

    it("acknowledge what can never be processed (other app, garbage) and dedupe by message id", async () => {
      const auth = await t.pubsub.authorization();
      await t
        .http()
        .post("/api/billing/google")
        .set("Authorization", auth)
        .send({ message: { data: "!!!" } })
        .expect(200);
      await t
        .http()
        .post("/api/billing/google")
        .set("Authorization", auth)
        .send({ nope: true })
        .expect(200);
      const foreign = FakePubSub.body({ ...subNote("tok.x", 4), packageName: "com.other.app" });
      await t
        .http()
        .post("/api/billing/google")
        .set("Authorization", auth)
        .send(foreign)
        .expect(200);
      expect(t.googlePlay.getCalls).toEqual([]);

      const { agent } = await t.signIn();
      const p = t.googlePlay.buy({ accountToken: await token(agent) });
      const dup = `msg-${randomUUID()}`;
      await rtdn(subNote(p, 4), dup).expect(200);
      await rtdn(subNote(p, 4), dup).expect(200);
      expect(t.googlePlay.getCalls.filter((c) => c === p)).toHaveLength(1);
      expect((await billing(agent)).plan).toBe("PRO");
    });

    it("answer 503 while Google can't be read, so Pub/Sub delivers again", async () => {
      const { agent } = await t.signIn();
      const p = t.googlePlay.buy({ accountToken: await token(agent) });
      const retry = `msg-${randomUUID()}`;
      t.googlePlay.down = true;
      await rtdn(subNote(p, 4), retry).expect(503);
      t.googlePlay.down = false;
      await rtdn(subNote(p, 4), retry).expect(200);
      expect((await billing(agent)).plan).toBe("PRO");
    });
  });
});

describe("both stores on one account", () => {
  it("the best subscription decides; one ending leaves the other", async () => {
    const { agent } = await t.signIn();
    const apple = t.appStore.buy({ accountToken: await token(agent), days: 10 });
    await submitIos(agent, apple.jws).expect(200);
    const google = t.googlePlay.buy({ accountToken: await token(agent), days: 300 });
    await submitAndroid(agent, google).expect(200);
    expect((await billing(agent)).store).toBe("PLAY_STORE");
    t.googlePlay.set(google, { subscriptionState: "SUBSCRIPTION_STATE_EXPIRED" });
    await rtdn(subNote(google, 13)).expect(200);
    expect(await billing(agent)).toMatchObject({
      plan: "PRO",
      store: "APP_STORE",
      storeStatus: "ACTIVE",
    });
  });
});
