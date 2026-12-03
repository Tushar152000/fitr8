import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApp, onboard, onboardingPayload, type TestApp } from "./support/app.js";

const inMonths = (n: number) => {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};

describe("plan", () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());

  it("requires sign-in", async () => {
    await t.http().post("/api/onboarding").send(onboardingPayload()).expect(401);
    await t.http().get("/api/targets").expect(401);
    await t.http().get("/api/plan").expect(401);
    await t.http().post("/api/goal/option").send({ choice: "KEEP_GOAL" }).expect(401);
  });

  it("asks for onboarding before targets and plan exist", async () => {
    const { agent } = await t.signIn();
    expect((await agent.get("/api/targets").expect(404)).body.error).toBe(
      "Finish onboarding first",
    );
    expect((await agent.get("/api/plan").expect(404)).body.error).toBe("Finish onboarding first");
  });

  it("PATCH /profile/timezone changes only the zone", async () => {
    await t.http().patch("/api/profile/timezone").send({ timezone: "Asia/Kolkata" }).expect(401);
    const { agent, userId } = await t.signIn();
    await agent.patch("/api/profile/timezone").send({ timezone: "Asia/Kolkata" }).expect(404);
    await onboard(agent);
    await agent.patch("/api/profile/timezone").send({ timezone: "Mars/Olympus" }).expect(400);
    await agent.patch("/api/profile/timezone").send({}).expect(400);
    const targets = await t.prisma.dailyTarget.count({ where: { userId } });
    const before = await t.prisma.profile.findUniqueOrThrow({ where: { userId } });
    const res = await agent
      .patch("/api/profile/timezone")
      .send({ timezone: "America/New_York" })
      .expect(200);
    expect(res.body).toEqual({ timezone: "America/New_York" });
    const after = await t.prisma.profile.findUniqueOrThrow({ where: { userId } });
    expect(after).toEqual({ ...before, timezone: "America/New_York", updatedAt: after.updatedAt });
    expect(await t.prisma.dailyTarget.count({ where: { userId } })).toBe(targets);
  });

  it("rejects an invalid onboarding payload", async () => {
    const { agent } = await t.signIn();
    const res = await agent.post("/api/onboarding").send({ sex: "MALE" }).expect(400);
    expect(res.body.error).toBe("Invalid input");
    await agent
      .post("/api/onboarding")
      .send(onboardingPayload({ goal: { type: "FAT_LOSS", targetDate: inMonths(6) } }))
      .expect(400);
  });

  it("accepts ages 13 to 100 only (Terms §2: FITR8 is not for children under 13)", async () => {
    const { agent } = await t.signIn();
    const yearsAgo = (n: number, days = 0) => {
      const d = new Date();
      d.setUTCFullYear(d.getUTCFullYear() - n);
      d.setUTCDate(d.getUTCDate() + days);
      return d.toISOString().slice(0, 10);
    };
    for (const birthDate of [yearsAgo(12), yearsAgo(13, 2), yearsAgo(101), "2020-13-40"]) {
      const res = await agent.post("/api/onboarding").send(onboardingPayload({ birthDate }));
      expect(res.status, birthDate).toBe(400);
    }
    await onboard(agent, { birthDate: yearsAgo(13, -2) });
    const me = await agent.get("/api/me").expect(200);
    expect(me.body.profile).toBeTruthy();
  });

  it("keeps a medical note only while the medical box is ticked", async () => {
    const { agent } = await t.signIn();
    await agent
      .post("/api/onboarding")
      .send(onboardingPayload({ medicalFlag: true, medicalNote: "x".repeat(501) }))
      .expect(400);

    await onboard(agent, { medicalFlag: true, medicalNote: "  Type 2 diabetes, on metformin  " });
    let me = await agent.get("/api/me").expect(200);
    expect(me.body.profile).toMatchObject({
      medicalFlag: true,
      medicalNote: "Type 2 diabetes, on metformin",
    });

    // Editing the plan with the box unticked drops the note, even if one is sent.
    await onboard(agent, { medicalFlag: false, medicalNote: "still here?" });
    me = await agent.get("/api/me").expect(200);
    expect(me.body.profile).toMatchObject({ medicalFlag: false, medicalNote: null });

    // Ticked with an empty note: no note.
    await onboard(agent, { medicalFlag: true, medicalNote: "   " });
    me = await agent.get("/api/me").expect(200);
    expect(me.body.profile).toMatchObject({ medicalFlag: true, medicalNote: null });
    // The profile without its owner id or row timestamps.
    for (const key of ["userId", "createdAt", "updatedAt"])
      expect(me.body.profile).not.toHaveProperty(key);
    expect(me.body.profile).toMatchObject({
      timezone: "Asia/Kolkata",
      onboardedAt: expect.any(String),
    });
  });

  it("onboards, stores targets and rebuilds the plan", async () => {
    const { userId, agent } = await t.signIn();
    const res = await agent
      .post("/api/onboarding")
      .send(onboardingPayload({ waistCm: 90, neckCm: 38 }))
      .expect(201);
    expect(res.body).toMatchObject({
      bmi: { value: expect.any(Number), category: expect.any(String) },
      bodyFatPct: expect.any(Number),
      // The summary carries the numbers only; the stored row is GET /api/targets.
      target: {
        kcal: expect.any(Number),
        proteinG: expect.any(Number),
        carbsG: expect.any(Number),
        fatG: expect.any(Number),
      },
      plan: {
        bmr: expect.any(Number),
        tdee: expect.any(Number),
        feasible: true,
        warnings: expect.any(Array),
      },
    });

    expect(Object.keys(res.body.target).sort()).toEqual(["carbsG", "fatG", "kcal", "proteinG"]);
    const targets = await agent.get("/api/targets").expect(200);
    expect(targets.body.target).toMatchObject({
      ...res.body.target,
      userId,
      reason: "Initial targets from onboarding",
    });

    const plan = await agent.get("/api/plan").expect(200);
    expect(plan.body.summary.target).toEqual(res.body.target);
    expect(plan.body).toMatchObject({
      goal: { type: "FAT_LOSS", targetWeightKg: 76 },
      metric: { weightKg: 82, waistCm: 90, neckCm: 38 },
      training: { daysPerWeek: 3, sessionMinutes: 45 },
    });

    // Re-running onboarding abandons the old goal.
    await onboard(agent, { weightKg: 80 });
    expect(await t.prisma.goal.count({ where: { userId, status: "ACTIVE" } })).toBe(1);
  });

  it("goal options: validates, no-ops on a feasible goal, and fixes a too-fast one", async () => {
    const { agent } = await t.signIn();
    await onboard(agent);
    await agent.post("/api/goal/option").send({ choice: "NOPE" }).expect(400);
    expect(
      (await agent.post("/api/goal/option").send({ choice: "KEEP_GOAL" }).expect(200)).body,
    ).toEqual({
      ok: true,
      changed: false,
    });

    const tooFast = { goal: { type: "FAT_LOSS", targetWeightKg: 65, targetDate: inMonths(1) } };
    const a = await t.signIn();
    const summary = await onboard(a.agent, tooFast);
    expect(summary.plan.feasible).toBe(false);
    const moved = await a.agent.post("/api/goal/option").send({ choice: "KEEP_GOAL" }).expect(200);
    expect(moved.body).toMatchObject({
      ok: true,
      changed: true,
      target: { reason: expect.stringMatching(/^Goal date moved to/) },
    });

    const b = await t.signIn();
    await onboard(b.agent, tooFast);
    const closer = await b.agent.post("/api/goal/option").send({ choice: "KEEP_DATE" }).expect(200);
    expect(closer.body.target.reason).toMatch(/^Target set to [\d.]+ kg by/);
    const plan = await b.agent.get("/api/plan").expect(200);
    expect(plan.body.goal.targetWeightKg).toBeGreaterThan(65);
  });
});
