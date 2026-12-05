import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApp, onboardingPayload, type TestApp } from "./support/app.js";

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});

const DAY = 86_400_000;

describe("Premium features", () => {
  it("answer 402 for their feature on the free plan, and buying Premium lifts them", async () => {
    const { userId, agent } = await t.signIn();
    await agent.post("/api/onboarding").send(onboardingPayload()).expect(201);
    expect((await agent.get("/api/billing").expect(200)).body).toMatchObject({
      plan: "FREE",
      limits: { scans: 0, coach: 0, labelScans: false, barcode: false, reminders: 3 },
    });
    const proRequired = (feature: string) => ({ reason: "pro_required", feature });

    // No photo is even uploaded on the free plan (2026-12-02: "snap is only for Premium").
    const upload = await agent
      .post("/api/meals/upload-url")
      .send({ contentType: "image/jpeg", sizeBytes: 1000 })
      .expect(402);
    expect(upload.body.details).toEqual(proRequired("photo_scan"));

    const photo = await agent
      .post("/api/meals")
      .send({ source: "PHOTO", mealType: "LUNCH", photoKey: `meals/${userId}/a.jpg` })
      .expect(402);
    expect(photo.body.details).toEqual(proRequired("photo_scan"));

    const label = await agent
      .post("/api/foods/label")
      .send({ photoKey: `meals/${userId}/x.jpg` })
      .expect(402);
    expect(label.body.details).toEqual(proRequired("label_scan"));

    const barcode = await agent.get("/api/foods/barcode/8901058000290").expect(402);
    expect(barcode.body.details).toEqual(proRequired("barcode"));

    const coach = await agent.post("/api/coach/chat").send({ message: "hi" }).expect(402);
    expect(coach.body.details).toEqual(proRequired("coach"));

    for (const n of [1, 2, 3]) {
      await agent
        .post("/api/reminders")
        .send({ title: `Reminder ${n}`, crons: ["0 9 * * *"] })
        .expect(201);
    }
    const fourth = await agent
      .post("/api/reminders")
      .send({ title: "Reminder 4", crons: ["0 9 * * *"] })
      .expect(402);
    expect(fourth.body.details).toEqual(proRequired("reminders"));
    expect((await agent.get("/api/reminders").expect(200)).body.max).toBe(3);

    // Buying Premium lifts every one of them.
    await agent.post("/api/billing/test-purchase").send({ period: "month" }).expect(200);
    expect((await agent.get("/api/usage").expect(200)).body).toMatchObject({
      plan: "PRO",
      limit: 10,
    });
    expect((await agent.get("/api/foods/barcode/8901058000290")).status).not.toBe(402);
    expect(
      (await agent.post("/api/foods/label").send({ photoKey: `meals/${userId}/x.jpg` })).status,
    ).not.toBe(402);
    expect((await agent.post("/api/coach/chat").send({ message: "hi" })).status).toBe(200);
    await agent
      .post("/api/reminders")
      .send({ title: "Reminder 4", crons: ["0 9 * * *"] })
      .expect(201);
    expect((await agent.get("/api/reminders").expect(200)).body.max).toBe(50);
  });
});

describe("test purchases (store billing not connected)", () => {
  it("give Premium in one tap for 30 or 365 days, and can be ended", async () => {
    const { agent } = await t.signIn();
    await t.http().post("/api/billing/test-purchase").send({ period: "month" }).expect(401);
    await agent.post("/api/billing/test-purchase").send({ period: "week" }).expect(400);

    const month = await agent
      .post("/api/billing/test-purchase")
      .send({ period: "month" })
      .expect(200);
    expect(month.body).toMatchObject({
      plan: "PRO",
      store: "TEST",
      period: "month",
      willRenew: false,
      testPurchases: true,
      limits: { scans: 10, coach: 40, barcode: true, reminders: 50 },
    });
    const days = (iso: string) => Math.round((new Date(iso).getTime() - Date.now()) / DAY);
    expect(days(month.body.proUntil)).toBe(30);

    const year = await agent
      .post("/api/billing/test-purchase")
      .send({ period: "year" })
      .expect(200);
    expect(days(year.body.proUntil)).toBe(365);
    expect(year.body.period).toBe("year");

    const ended = await agent.delete("/api/billing/test-purchase").expect(200);
    expect(ended.body).toMatchObject({ plan: "FREE", proUntil: null, store: null });
  });

  it("are refused once a store is connected, and test Premium given earlier stops counting", async () => {
    const { agent } = await t.signIn();
    await agent.post("/api/billing/test-purchase").send({ period: "year" }).expect(200);
    for (const store of [t.appStore, t.googlePlay]) {
      store.enabled = true;
      try {
        const billing = (await agent.get("/api/billing").expect(200)).body;
        expect(billing).toMatchObject({ testPurchases: false, plan: "FREE" });
        await agent.post("/api/billing/test-purchase").send({ period: "month" }).expect(404);
        await agent.delete("/api/billing/test-purchase").expect(404);
      } finally {
        store.enabled = false;
      }
    }
    expect((await agent.get("/api/billing").expect(200)).body.plan).toBe("PRO");
  });
});
