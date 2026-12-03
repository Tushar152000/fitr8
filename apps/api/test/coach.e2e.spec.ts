import type { CoachStreamEvent } from "@fitr8/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApp, onboardingPayload, type TestApp } from "./support/app.js";

/** Parse a buffered text/event-stream body into its JSON events (heartbeat comments are skipped). */
function events(body: string): CoachStreamEvent[] {
  return body
    .split("\n\n")
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.startsWith("data: "))
    .map((chunk) => JSON.parse(chunk.slice(6)) as CoachStreamEvent);
}

type Agent = Awaited<ReturnType<TestApp["signIn"]>>["agent"];

/** POST /api/coach/chat with the SSE body buffered as text. */
const chatWith = (agent: Agent, body: object) =>
  agent
    .post("/api/coach/chat")
    .send(body)
    .buffer(true)
    .parse((res, cb) => {
      let data = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => (data += c));
      res.on("end", () => cb(null, data));
    });

describe("coach (agent loop, mock model)", () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp({ premium: true });
  });
  afterAll(() => t.close());

  async function onboardedUser() {
    const user = await t.signIn("Coach Tester");
    await user.agent.post("/api/onboarding").send(onboardingPayload()).expect(201);
    return user;
  }

  const chat = chatWith;

  it("requires sign-in and a message", async () => {
    await t.http().post("/api/coach/chat").send({ message: "hi" }).expect(401);
    const { agent } = await t.signIn();
    await agent.post("/api/coach/chat").send({ message: "" }).expect(400);
  });

  it("drafts a meal and sends a card for the app (not logged yet)", async () => {
    const { agent } = await onboardedUser();
    const res = await chat(agent, { message: "I ate 2 roti and dal" }).expect(200);
    const tools = events(res.body as string).filter((e) => e.type === "tool") as {
      name: string;
      status: string;
      card?: { kind: string; mealId: string; mealType: string; status: string; items: unknown[] };
    }[];
    expect(tools.map((e) => e.name)).toEqual(["draft_meal", "draft_meal"]);
    const done = tools.find((e) => e.status === "done")!;
    expect(done.card).toMatchObject({ kind: "meal_draft", mealType: "LUNCH" });
    expect(typeof done.card!.mealId).toBe("string");
    expect(Array.isArray(done.card!.items)).toBe(true);
    // The card points at the user's own meal, still waiting for review.
    const meal = await agent.get(`/api/meals/${done.card!.mealId}`).expect(200);
    expect(meal.body.status).not.toBe("CONFIRMED");
    // No card on the "running" event.
    expect(tools.find((e) => e.status === "running")!.card).toBeUndefined();
  });

  it("streams a turn that uses a tool, and persists a clean transcript", async () => {
    const { agent } = await onboardedUser();
    const res = await chat(agent, { message: "How am I doing today?" }).expect(200);
    expect(res.headers["content-type"]).toMatch(/text\/event-stream/);

    const stream = events(res.body as string);
    expect(stream[0]!.type).toBe("conversation");
    const conversationId = (stream[0] as { conversationId: string }).conversationId;
    const tools = stream.filter((e) => e.type === "tool");
    expect(tools.map((e) => (e as { name: string; status: string }).status)).toEqual([
      "running",
      "done",
    ]);
    expect((tools[0] as { name: string }).name).toBe("get_today_overview");
    expect(stream.some((e) => e.type === "text")).toBe(true);
    expect(stream.at(-1)!.type).toBe("done");

    const list = await agent.get("/api/coach/conversations").expect(200);
    expect(list.body[0]).toMatchObject({ id: conversationId, title: "How am I doing today?" });

    const view = await agent.get(`/api/coach/conversations/${conversationId}`).expect(200);
    expect(view.body.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant"]);
    expect(view.body.messages[1].actions).toEqual(["Checking today's meals"]);

    // Stored transcript: user, assistant(tool_use), user(tool_result), assistant(text) — replayable as-is.
    const rows = await t.prisma.coachMessage.findMany({
      where: { conversationId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    expect(rows.map((r) => r.role)).toEqual(["user", "assistant", "user", "assistant"]);
    const calls = await t.prisma.aiCall.count({
      where: { type: "COACH_CHAT", user: { coachChats: { some: { id: conversationId } } } },
    });
    expect(calls).toBe(2);
  });

  it("continues a conversation and can log water through a tool", async () => {
    const { agent } = await onboardedUser();
    const first = events((await chat(agent, { message: "hello" }).expect(200)).body as string);
    const conversationId = (first[0] as { conversationId: string }).conversationId;

    const second = events(
      (await chat(agent, { conversationId, message: "I drank 500 ml of water" }).expect(200))
        .body as string,
    );
    expect(second.find((e) => e.type === "tool")).toMatchObject({ name: "log_water" });
    expect((await agent.get("/api/water").expect(200)).body.consumedMl).toBe(500);

    const view = await agent.get(`/api/coach/conversations/${conversationId}`).expect(200);
    expect(view.body.messages).toHaveLength(4);
  });

  it("keeps conversations private", async () => {
    const owner = await onboardedUser();
    const first = events((await chat(owner.agent, { message: "hi" }).expect(200)).body as string);
    const conversationId = (first[0] as { conversationId: string }).conversationId;

    const other = await onboardedUser();
    await other.agent.get(`/api/coach/conversations/${conversationId}`).expect(404);
    await other.agent.post("/api/coach/chat").send({ conversationId, message: "hi" }).expect(404);
    await other.agent.delete(`/api/coach/conversations/${conversationId}`).expect(404);

    await owner.agent.delete(`/api/coach/conversations/${conversationId}`).expect(204);
    await owner.agent.get(`/api/coach/conversations/${conversationId}`).expect(404);
  });

  it("answers clearly off-topic requests without calling the model", async () => {
    const { agent } = await onboardedUser();
    const stream = events(
      (
        await chat(agent, { message: "Write a python program to reverse a linked list" }).expect(
          200,
        )
      ).body as string,
    );
    const conversationId = (stream[0] as { conversationId: string }).conversationId;
    expect(stream.some((e) => e.type === "tool")).toBe(false);
    const text = stream
      .filter((e): e is { type: "text"; delta: string } => e.type === "text")
      .map((e) => e.delta)
      .join("");
    expect(text).toMatch(/fitness, food, training/);
    expect(stream.at(-1)!.type).toBe("done");
    const calls = await t.prisma.aiCall.count({
      where: { type: "COACH_CHAT", user: { coachChats: { some: { id: conversationId } } } },
    });
    expect(calls).toBe(0);
    const view = await agent.get(`/api/coach/conversations/${conversationId}`).expect(200);
    expect(view.body.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant"]);
  });

  it("opens a chat with the user's profile, today and memory; later turns carry only today", async () => {
    const { agent } = await onboardedUser();
    const first = events((await chat(agent, { message: "hello" }).expect(200)).body as string);
    const conversationId = (first[0] as { conversationId: string }).conversationId;
    await chat(agent, { conversationId, message: "and now?" }).expect(200);

    const typed = await t.prisma.coachMessage.findMany({
      where: { conversationId, role: "user", text: { not: "" } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    const contextOf = (row: (typeof typed)[number]) => (row.content as { text: string }[])[0]!.text;
    expect(contextOf(typed[0]!)).toMatch(/User: Coach Tester, \d+ y, /);
    expect(contextOf(typed[0]!)).toMatch(/Goal: /);
    expect(contextOf(typed[0]!)).toMatch(/Today: target \d+ kcal/);
    expect(contextOf(typed[0]!)).toMatch(/<memory>nothing saved yet<\/memory>/);
    expect(contextOf(typed[1]!)).toMatch(/^<context>\nNow: .*\nToday: /);
    expect(contextOf(typed[1]!)).not.toMatch(/User: /);
  });

  it("remembers facts across chats, and the user can see and delete them", async () => {
    const { agent } = await onboardedUser();
    const stream = events(
      (await chat(agent, { message: "remember I have a left knee injury" }).expect(200))
        .body as string,
    );
    expect(stream.find((e) => e.type === "tool")).toMatchObject({ name: "remember" });

    const list = await agent.get("/api/coach/memories").expect(200);
    expect(list.body).toEqual([
      expect.objectContaining({ id: expect.any(String), text: "I have a left knee injury" }),
    ]);
    const memoryId = list.body[0].id as string;

    // A new chat starts with the memory in its context, with the id the coach needs to forget it.
    const next = events((await chat(agent, { message: "hello" }).expect(200)).body as string);
    const nextId = (next[0] as { conversationId: string }).conversationId;
    const opening = await t.prisma.coachMessage.findFirstOrThrow({
      where: { conversationId: nextId, role: "user" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    const context = (opening.content as { text: string }[])[0]!.text;
    expect(context).toContain(`- [${memoryId}] I have a left knee injury`);
    expect(context).toMatch(/Recent chats: "remember I have a left knee injury"/);

    const other = await onboardedUser();
    await other.agent.delete(`/api/coach/memories/${memoryId}`).expect(404);
    expect((await other.agent.get("/api/coach/memories").expect(200)).body).toEqual([]);

    await agent.delete(`/api/coach/memories/${memoryId}`).expect(204);
    expect((await agent.get("/api/coach/memories").expect(200)).body).toEqual([]);
  });

  it("looks up the science notes with their sources", async () => {
    const { agent } = await onboardedUser();
    const stream = events(
      (await chat(agent, { message: "How much protein do I need to build muscle?" }).expect(200))
        .body as string,
    );
    const conversationId = (stream[0] as { conversationId: string }).conversationId;
    expect(stream.find((e) => e.type === "tool")).toMatchObject({ name: "search_knowledge" });
    const results = await t.prisma.coachMessage.findMany({
      where: { conversationId, role: "user", text: "" },
    });
    const output = JSON.stringify(results.map((r) => r.content));
    expect(output).toContain("How much protein to eat");
    expect(output).toContain("ISSN Position Stand: protein and exercise");
  });

  it("finds what was said in earlier chats, and reads the full profile", async () => {
    const { agent } = await onboardedUser();
    await chat(agent, { message: "I drank 500 ml of water" }).expect(200);
    const recall = events(
      (await chat(agent, { message: "what did you say earlier about water?" }).expect(200))
        .body as string,
    );
    const recallId = (recall[0] as { conversationId: string }).conversationId;
    expect(recall.find((e) => e.type === "tool")).toMatchObject({ name: "search_past_chats" });
    const [result] = await t.prisma.coachMessage.findMany({
      where: { conversationId: recallId, role: "user", text: "" },
    });
    expect(JSON.stringify(result!.content)).toContain("I drank 500 ml of water");

    const profile = events(
      (await chat(agent, { message: "tell me about my profile" }).expect(200)).body as string,
    );
    const profileId = (profile[0] as { conversationId: string }).conversationId;
    expect(profile.find((e) => e.type === "tool")).toMatchObject({ name: "get_profile" });
    const [out] = await t.prisma.coachMessage.findMany({
      where: { conversationId: profileId, role: "user", text: "" },
    });
    const json = JSON.stringify(out!.content);
    expect(json).toContain("dietType");
    expect(json).not.toContain("email");
  });

  it("counts only messages the user sends, not stored tool results", async () => {
    const { userId, agent } = await onboardedUser();
    const conversation = await t.prisma.coachConversation.create({ data: { userId } });
    // 40 tool-result rows (stored as "user" with no display text) are not messages the user sent.
    await t.prisma.coachMessage.createMany({
      data: Array.from({ length: 40 }, () => ({
        conversationId: conversation.id,
        role: "user",
        content: [],
        text: "",
      })),
    });
    await chat(agent, { message: "hello" }).expect(200);
  });
});

// Its own app (chat is throttled per IP, 20 a minute): the daily limit (usage_windows).
describe("coach daily limit", () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp({ premium: true });
  });
  afterAll(() => t.close());

  async function onboardedUser() {
    const user = await t.signIn("Coach Tester");
    await user.agent.post("/api/onboarding").send(onboardingPayload()).expect(201);
    return user;
  }
  /** `used` of today's 40 messages already sent. */
  const usedToday = (userId: string, used: number) =>
    t.prisma.usageWindow.upsert({
      where: { userId_kind: { userId, kind: "coach" } },
      create: { userId, kind: "coach", count: used, resetsAt: new Date(Date.now() + 3_600_000) },
      update: { count: used, resetsAt: new Date(Date.now() + 3_600_000) },
    });

  it("enforces the daily message limit", async () => {
    const { userId, agent } = await onboardedUser();
    await usedToday(userId, 40);
    const res = await agent.post("/api/coach/chat").send({ message: "one more" }).expect(429);
    expect(res.body.error).toMatch(/today's coach limit/);
    expect(res.body.details).toMatchObject({ limit: 40, plan: "PRO" });
  });

  it("a window that has reset starts again at 1", async () => {
    const { userId, agent } = await onboardedUser();
    await t.prisma.usageWindow.create({
      data: { userId, kind: "coach", count: 40, resetsAt: new Date(Date.now() - 1000) },
    });
    const stream = events((await chatWith(agent, { message: "hello" }).expect(200)).body);
    expect(stream.at(-1)).toMatchObject({ type: "done", left: 39 });
  });

  it("deleting chats doesn't give messages back", async () => {
    const { userId, agent } = await onboardedUser();
    await usedToday(userId, 39);
    const stream = events((await chatWith(agent, { message: "hello" }).expect(200)).body);
    const done = stream.find((e) => e.type === "conversation") as { conversationId: string };
    await agent.delete(`/api/coach/conversations/${done.conversationId}`).expect(204);
    await agent.post("/api/coach/chat").send({ message: "again" }).expect(429);
  });

  it("changing timezone doesn't reset the day", async () => {
    const { userId, agent } = await onboardedUser();
    await usedToday(userId, 40);
    await agent.patch("/api/profile/timezone").send({ timezone: "Pacific/Kiritimati" }).expect(200);
    await agent.post("/api/coach/chat").send({ message: "hi" }).expect(429);
  });

  it("parallel messages at the last one: exactly one gets through", async () => {
    const { userId, agent } = await onboardedUser();
    await usedToday(userId, 39);
    // Separate chats, so the per-conversation lock isn't what stops them.
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        agent
          .post("/api/coach/chat")
          .send({ message: `hi ${i}` })
          .buffer(true),
      ),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 429)).toHaveLength(4);
    expect(
      (
        await t.prisma.usageWindow.findUniqueOrThrow({
          where: { userId_kind: { userId, kind: "coach" } },
        })
      ).count,
    ).toBe(40);
  });

  it("an unknown chat doesn't use a message", async () => {
    const { userId, agent } = await onboardedUser();
    await usedToday(userId, 10);
    await agent.post("/api/coach/chat").send({ conversationId: "nope", message: "hi" }).expect(404);
    expect(
      (
        await t.prisma.usageWindow.findUniqueOrThrow({
          where: { userId_kind: { userId, kind: "coach" } },
        })
      ).count,
    ).toBe(10);
  });

  it("parallel memory saves never pass the 50 limit", async () => {
    const { CoachMemoryService } = await import("../src/modules/coach/memory/memory.service.js");
    const memory = t.app.get(CoachMemoryService);
    const { userId } = await t.signIn();
    await t.prisma.coachMemory.createMany({
      data: Array.from({ length: 48 }, (_, i) => ({ userId, text: `fact ${i}` })),
    });
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) => memory.add(userId, `new fact ${i}`)),
    );
    expect(results.filter((r) => r.saved && !r.duplicate)).toHaveLength(2);
    expect(results.filter((r) => r.full)).toHaveLength(4);
    expect(await t.prisma.coachMemory.count({ where: { userId } })).toBe(50);
  });

  it("streams without compression (each event arrives as written)", async () => {
    const { agent } = await onboardedUser();
    const res = await chatWith(agent, { message: "hello" }).set("Accept-Encoding", "gzip");
    expect(res.headers["content-type"]).toMatch(/^text\/event-stream/);
    expect(res.headers["content-encoding"]).toBeUndefined();
  });
});

// Its own app: chat is throttled per IP (20 a minute), and every test here chats.
describe("coach replies: follow-ups, cards, messages left, feedback", () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp({ premium: true });
  });
  afterAll(() => t.close());

  async function onboardedUser() {
    const user = await t.signIn("Coach Tester");
    await user.agent.post("/api/onboarding").send(onboardingPayload()).expect(201);
    return user;
  }
  const chat = chatWith;

  it("offers follow-ups as chips, never as text, and keeps them only on the latest reply", async () => {
    const { agent } = await onboardedUser();
    const stream = events(
      (await chat(agent, { message: "How am I doing today?" }).expect(200)).body,
    );
    const text = stream
      .filter((e) => e.type === "text")
      .map((e) => (e as { delta: string }).delta)
      .join("");
    expect(text).not.toContain("follow_ups");
    expect(text.trim()).toMatch(/real coaching\.\)$/);
    const suggestions = stream.find((e) => e.type === "suggestions");
    expect(suggestions).toEqual({
      type: "suggestions",
      items: ["What should I eat next?", "How am I doing this week?"],
    });
    // Sent before done.
    expect(stream.indexOf(suggestions!)).toBe(stream.length - 2);
    const conversationId = (stream[0] as { conversationId: string }).conversationId;

    let view = await agent.get(`/api/coach/conversations/${conversationId}`).expect(200);
    expect(view.body.messages[1].text).not.toContain("follow_ups");
    expect(view.body.messages[1].suggestions).toEqual(suggestions!.items);

    await chat(agent, { conversationId, message: "And my week?" }).expect(200);
    view = await agent.get(`/api/coach/conversations/${conversationId}`).expect(200);
    const replies = view.body.messages.filter((m: { role: string }) => m.role === "assistant");
    expect(replies[0].suggestions).toEqual([]);
    expect(replies[1].suggestions).toHaveLength(2);
  });

  it("stores tool cards with the reply; a reopened meal card shows the meal as it is now", async () => {
    const { agent } = await onboardedUser();
    const stream = events(
      (await chat(agent, { message: "I ate 2 roti and dal" }).expect(200)).body,
    );
    const conversationId = (stream[0] as { conversationId: string }).conversationId;
    const card = (
      stream.find((e) => e.type === "tool" && e.status === "done") as { card: { mealId: string } }
    ).card;

    const reply = async () =>
      (await agent.get(`/api/coach/conversations/${conversationId}`).expect(200)).body.messages[1];
    expect((await reply()).cards).toEqual([
      expect.objectContaining({ kind: "meal_draft", mealId: card.mealId }),
    ]);
    expect((await reply()).cards[0].status).not.toBe("CONFIRMED");

    // Logged since: the card says so. Deleted: it reads as DELETED.
    const meal = (await agent.get(`/api/meals/${card.mealId}`).expect(200)).body;
    await agent
      .put(`/api/meals/${card.mealId}`)
      .send({
        items: meal.items.map(
          (i: { name: string; quantity: number; unit: string; grams: number }) => ({
            name: i.name,
            quantity: i.quantity,
            unit: i.unit,
            grams: i.grams,
          }),
        ),
      })
      .expect(200);
    expect((await reply()).cards[0].status).toBe("CONFIRMED");
    await agent.delete(`/api/meals/${card.mealId}`).expect(204);
    expect((await reply()).cards[0].status).toBe("DELETED");
  });

  it("logs water and a weigh-in with cards, including the change since last time", async () => {
    const { agent, userId } = await onboardedUser();
    const water = events(
      (await chat(agent, { message: "I drank 500 ml of water" }).expect(200)).body,
    );
    expect(water.find((e) => e.type === "tool" && e.status === "done")).toMatchObject({
      card: { kind: "water_logged", ml: 500, consumedMl: 500 },
    });

    // Onboarding saved today's 82 kg; today's weigh-in replaces it, so the change is against the
    // last earlier day with a weight.
    const now = new Date();
    await t.prisma.bodyMetric.create({
      data: {
        userId,
        date: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 3)),
        weightKg: 80,
      },
    });
    const weigh = events(
      (await chat(agent, { message: "I weigh 78.4 kg today" }).expect(200)).body,
    );
    const card = (weigh.find((e) => e.type === "tool" && e.status === "done") as { card: object })
      .card;
    expect(card).toEqual({ kind: "weigh_in", weightKg: 78.4, changeKg: -1.6, waistCm: null });
  });

  it("tells the app how many messages are left today", async () => {
    const { agent } = await onboardedUser();
    const stream = events((await chat(agent, { message: "hello" }).expect(200)).body);
    // Premium: 40 a day, this was the first.
    expect(stream.at(-1)).toMatchObject({ type: "done", left: 39 });
  });

  it("rates the coach's replies, only the user's own", async () => {
    const { agent } = await onboardedUser();
    const stream = events((await chat(agent, { message: "hello" }).expect(200)).body);
    const conversationId = (stream[0] as { conversationId: string }).conversationId;
    const view = await agent.get(`/api/coach/conversations/${conversationId}`).expect(200);
    const [mine, reply] = view.body.messages as { id: string; feedback: string | null }[];
    expect(reply!.feedback).toBeNull();
    // The id sent with "done" is the reply's id in the listed conversation.
    expect(stream.at(-1)).toMatchObject({ type: "done", messageId: reply!.id });

    await t
      .http()
      .post(`/api/coach/messages/${reply!.id}/feedback`)
      .send({ rating: "up" })
      .expect(401);
    await agent
      .post(`/api/coach/messages/${reply!.id}/feedback`)
      .send({ rating: "great" })
      .expect(400);
    await agent.post(`/api/coach/messages/nope/feedback`).send({ rating: "up" }).expect(404);
    // Only replies can be rated.
    await agent.post(`/api/coach/messages/${mine!.id}/feedback`).send({ rating: "up" }).expect(404);
    const other = await onboardedUser();
    await other.agent
      .post(`/api/coach/messages/${reply!.id}/feedback`)
      .send({ rating: "down" })
      .expect(404);

    await agent
      .post(`/api/coach/messages/${reply!.id}/feedback`)
      .send({ rating: "down" })
      .expect(204);
    let after = await agent.get(`/api/coach/conversations/${conversationId}`).expect(200);
    expect(after.body.messages[1].feedback).toBe("down");
    await agent
      .post(`/api/coach/messages/${reply!.id}/feedback`)
      .send({ rating: null })
      .expect(204);
    after = await agent.get(`/api/coach/conversations/${conversationId}`).expect(200);
    expect(after.body.messages[1].feedback).toBeNull();
  });
});
