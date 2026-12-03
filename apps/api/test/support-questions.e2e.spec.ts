import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApp, type TestApp } from "./support/app.js";

/** Questions the website help bot can't answer, collected for /admin/support. */
describe("support questions (admin)", () => {
  let t: TestApp;
  const adminEmail = `support-admin-${randomUUID()}@test.fitlens`;

  beforeAll(async () => {
    t = await createTestApp({
      env: { ADMIN_EMAILS: adminEmail, SUPPORT_DAILY_LIMIT: "1000", AUTH_RATE_LIMIT: "1000" },
    });
  });
  afterAll(() => t.close());

  /** A made-up word with no digits (6 or more digits in a row would be stripped as a phone number). */
  const made = (prefix: string) =>
    prefix +
    Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join(
      "",
    );
  const ask = (message: string) => t.http().post("/api/support/chat").send({ message });
  async function staff(email: string, name = "Staff Person") {
    const agent = t.browser();
    await agent.post("/api/auth/dev").send({ email, name }).expect(200);
    return agent;
  }

  it("requires a session and staff access", async () => {
    await t.http().get("/api/admin/support/questions").expect(401);
    const { agent } = await t.signIn();
    await agent.get("/api/admin/support/questions").expect(403);
  });

  it("collects an unanswered question once, counting repeats and removing personal details", async () => {
    const word = made("zorblax");
    // Made-up words, so the FAQ search finds nothing (ordinary words like "work" would match).
    await ask(`${word} blorptz asha@example.com +91 98765 43210`).expect(200);
    await ask(`${word}, BLORPTZ somebody@else.org 9876543210?`).expect(200);

    const admin = await staff(adminEmail, "Support Admin");
    const res = await admin.get("/api/admin/support/questions").expect(200);
    expect(res.headers["cache-control"]).toContain("no-store");
    const row = res.body.items.find((q: { question: string }) => q.question.includes(word));
    expect(row).toMatchObject({ count: 2, status: "OPEN" });
    expect(row.question).not.toMatch(/@|98765|9876543210/);
    expect(res.body.open).toBeGreaterThanOrEqual(1);
  });

  it("does not collect greetings, off-topic questions or questions the FAQ answers", async () => {
    const before = await t.prisma.supportQuestion.count();
    await ask("hello").expect(200);
    await ask("write a python function for a linked list").expect(200);
    await ask("Is FITR8 free?").expect(200);
    expect(await t.prisma.supportQuestion.count()).toBe(before);
  });

  it("lets the team mark a question answered or ignored, and reopens an answered one that is asked again", async () => {
    const word = made("quuxify");
    await ask(`${word} plonkz`).expect(200);
    const admin = await staff(adminEmail, "Support Admin");
    await admin.get("/api/admin/support/questions?status=OPEN").expect(200);
    // The test database keeps questions from earlier runs (most asked first), so this one may not
    // be on the first page: look its id up directly.
    const row = await t.prisma.supportQuestion.findFirstOrThrow({
      where: { question: { contains: word } },
    });

    await admin
      .patch(`/api/admin/support/questions/${row.id}`)
      .send({ status: "NOPE" })
      .expect(400);
    await admin
      .patch("/api/admin/support/questions/missing")
      .send({ status: "IGNORED" })
      .expect(404);
    const done = await admin
      .patch(`/api/admin/support/questions/${row.id}`)
      .send({ status: "ANSWERED" })
      .expect(200);
    expect(done.body).toMatchObject({ id: row.id, status: "ANSWERED", count: 1 });
    const answered = await admin.get("/api/admin/support/questions?status=ANSWERED").expect(200);
    expect(answered.body.items.some((q: { id: string }) => q.id === row.id)).toBe(true);

    // Still unanswered by the bot: back on the open list with the new count.
    await ask(`${word} plonkz`).expect(200);
    const again = await t.prisma.supportQuestion.findUniqueOrThrow({ where: { id: row.id } });
    expect(again).toMatchObject({ status: "OPEN", count: 2 });
  });

  it("gives editors access, authors none, and validates the page and status", async () => {
    const admin = await staff(adminEmail, "Support Admin");
    const editorEmail = `support-editor-${randomUUID()}@test.fitlens`;
    const authorEmail = `support-author-${randomUUID()}@test.fitlens`;
    await admin.post("/api/admin/staff").send({ email: editorEmail, role: "EDITOR" }).expect(201);
    await admin.post("/api/admin/staff").send({ email: authorEmail, role: "AUTHOR" }).expect(201);

    const editor = await staff(editorEmail);
    const author = await staff(authorEmail);
    expect((await editor.get("/api/admin/me").expect(200)).body.sections.support).toEqual({
      read: true,
      manage: true,
    });
    expect((await author.get("/api/admin/me").expect(200)).body.sections.support).toEqual({
      read: false,
      manage: false,
    });
    await editor.get("/api/admin/support/questions").expect(200);
    await author.get("/api/admin/support/questions").expect(403);
    await admin.get("/api/admin/support/questions?page=0").expect(400);
    await admin.get("/api/admin/support/questions?status=SOMETHING").expect(400);
  });
});
