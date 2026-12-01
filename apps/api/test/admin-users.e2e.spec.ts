import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApp, onboard, type TestApp } from "./support/app.js";

/** The admin's Users section (GET /api/admin/users): active users, signups, recently active. */
describe("admin users", () => {
  let t: TestApp;
  const adminEmail = `users-admin-${randomUUID()}@test.fitlens`;
  beforeAll(async () => {
    t = await createTestApp({ env: { ADMIN_EMAILS: adminEmail } });
  });
  afterAll(() => t.close());

  async function staff(email: string, name = "Staff Person") {
    const agent = t.browser();
    await agent.post("/api/auth/dev").send({ email, name }).expect(200);
    return agent;
  }

  it("requires sign-in", async () => {
    await t.http().get("/api/admin/users").expect(401);
  });

  it("is for admins only (403 for non-staff and editors)", async () => {
    const user = await t.signIn();
    await user.agent.get("/api/admin/users").expect(403);

    const admin = await staff(adminEmail, "Users Admin");
    const editorEmail = `users-editor-${randomUUID()}@test.fitlens`;
    await admin.post("/api/admin/staff").send({ email: editorEmail, role: "EDITOR" }).expect(201);
    const editor = await staff(editorEmail);
    expect((await editor.get("/api/admin/me").expect(200)).body.sections.users).toEqual({
      read: false,
    });
    await editor.get("/api/admin/users").expect(403);

    expect((await admin.get("/api/admin/me").expect(200)).body.sections.users).toEqual({
      read: true,
    });
  });

  it("counts active users, signups, onboarded and Premium, and lists the recently active", async () => {
    const admin = await staff(adminEmail, "Users Admin");
    const before = (await admin.get("/api/admin/users").expect(200)).body;

    // A new, onboarded Premium user who just signed in.
    const fresh = await t.signIn("Fresh Person");
    await onboard(fresh.agent);
    await t.premium(fresh.userId);

    const res = await admin.get("/api/admin/users").expect(200);
    expect(res.headers["cache-control"]).toContain("no-store");
    const o = res.body;
    expect(o.totals.users).toBe(before.totals.users + 1);
    expect(o.totals.onboarded).toBe(before.totals.onboarded + 1);
    expect(o.totals.premium).toBe(before.totals.premium + 1);
    expect(o.active.day).toBeGreaterThanOrEqual(1);
    expect(o.active.week).toBeGreaterThanOrEqual(o.active.day);
    expect(o.active.month).toBeGreaterThanOrEqual(o.active.week);
    expect(o.signups.day).toBe(before.signups.day + 1);
    expect(o.signups.series).toHaveLength(14);
    expect(o.signups.series.at(-1).count).toBeGreaterThanOrEqual(1);

    const row = o.recent.find((r: { id: string }) => r.id === fresh.userId);
    expect(row).toMatchObject({
      name: "Fresh Person",
      email: expect.any(String),
      plan: "PRO",
      client: expect.stringMatching(/^(WEB|MOBILE)$/),
      lastSeenAt: expect.any(String),
      joinedAt: expect.any(String),
    });
    expect(o.recent.length).toBeLessThanOrEqual(25);
    // One row per person.
    const ids = o.recent.map((r: { id: string }) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("restores an account inside its 30-day deletion window (admins only)", async () => {
    const admin = await staff(adminEmail, "Users Admin");
    const person = await t.signIn("Leaving Person");
    await admin.post(`/api/admin/users/${person.userId}/restore`).expect(409);
    await person.agent.delete("/api/account").expect(204);

    const closed = await admin.get(`/api/admin/users/${person.userId}`).expect(200);
    expect(closed.body.deleteAfter).toEqual(expect.any(String));
    const editorEmail = `users-editor3-${randomUUID()}@test.fitlens`;
    await admin.post("/api/admin/staff").send({ email: editorEmail, role: "EDITOR" }).expect(201);
    await (await staff(editorEmail)).post(`/api/admin/users/${person.userId}/restore`).expect(403);

    const restored = await admin.post(`/api/admin/users/${person.userId}/restore`).expect(200);
    expect(restored.body).toMatchObject({ id: person.userId, deleteAfter: null });
    await admin.post("/api/admin/users/nope/restore").expect(404);
  });

  it("shows one person's basics to admins (no health values), 404 for an unknown id", async () => {
    const admin = await staff(adminEmail, "Users Admin");
    const person = await t.signIn("Detail Person");
    await onboard(person.agent);
    await person.agent.post("/api/water").send({ ml: 250 }).expect(201);

    // Editors can't; unknown ids are 404.
    const editorEmail = `users-editor2-${randomUUID()}@test.fitlens`;
    await admin.post("/api/admin/staff").send({ email: editorEmail, role: "EDITOR" }).expect(201);
    const editor = await staff(editorEmail);
    await editor.get(`/api/admin/users/${person.userId}`).expect(403);
    await admin.get("/api/admin/users/nope").expect(404);

    const res = await admin.get(`/api/admin/users/${person.userId}`).expect(200);
    expect(res.headers["cache-control"]).toContain("no-store");
    expect(res.body).toMatchObject({
      id: person.userId,
      name: "Detail Person",
      email: expect.any(String),
      joinedAt: expect.any(String),
      onboardedAt: expect.any(String),
      timezone: "Asia/Kolkata",
      plan: { plan: "FREE", lifetime: false },
      goal: { type: "FAT_LOSS", startDate: expect.any(String), targetDate: expect.any(String) },
      usage: {
        mealsLogged: 0,
        mealsLast7Days: 0,
        lastMealAt: null,
        waterLogs: 1,
        workoutsLogged: 0,
        coachMessages: 0,
      },
    });
    expect(res.body.sessions.length).toBeGreaterThanOrEqual(1);
    // Basics only: no health values in the payload.
    const raw = JSON.stringify(res.body);
    for (const key of ["weightKg", "heightCm", "waistCm", "birthDate", "sex", "bodyFat"])
      expect(raw).not.toContain(key);
  });
});
