import { describe, expect, it, vi } from "vitest";
import type { Env } from "../../config/config.module.js";
import type { PrismaService } from "../../infra/prisma/prisma.service.js";
import type { SupportAnswerer, SupportModelReply } from "../ai/index.js";
import { SupportFaqService } from "./support-faq.service.js";
import { SupportQuestionsService } from "./support-questions.service.js";
import { SupportRetriever } from "./support-retriever.js";
import { SUPPORT_REPLIES, SupportService, isOffTopicForSupport } from "./support.service.js";

const FREE = { slug: "free", question: "Is FITR8 free?", answer: "Yes, you can start free." };
const PRICE = { slug: "price", question: "How much is Premium?", answer: "₹189 a month." };
const CANCEL = { slug: "cancel", question: "How do I cancel?", answer: "In the store settings." };
const KNOWLEDGE = [FREE, PRICE, CANCEL];

interface Opts {
  matches?: (typeof FREE)[];
  model?: Partial<SupportModelReply>;
  fails?: boolean;
  limit?: number;
}

function setup(opts: Opts = {}) {
  const calls: unknown[] = [];
  const prisma = { aiCall: { create: vi.fn(async (a: unknown) => calls.push(a)) } };
  const search = vi.fn(
    async (_text: string, _limit?: number, _opts?: object) => opts.matches ?? [FREE],
  );
  const all = vi.fn(async () => KNOWLEDGE);
  const record = vi.fn(async (_question: string) => undefined);
  const answer = vi.fn(async () => {
    if (opts.fails) throw new Error("model down");
    return {
      data: { reply: "Yes, it's free.", followUps: [], noAnswer: false, ...opts.model },
      usage: { provider: "t", model: "m", latencyMs: 5 },
    };
  });
  const answerer = { name: "t", answer } as SupportAnswerer;
  const faqs = { search, all } as unknown as SupportFaqService;
  const service = new SupportService(
    { SUPPORT_DAILY_LIMIT: opts.limit ?? 3 } as Env,
    prisma as unknown as PrismaService,
    faqs,
    { record } as unknown as SupportQuestionsService,
    new SupportRetriever(faqs, answerer),
    answerer,
  );
  return { service, search, answer, calls, record };
}

const ask = (message: string, history: { role: "user" | "assistant"; text: string }[] = []) => ({
  message,
  history,
});

describe("SupportService", () => {
  it("gives the model only the retrieved FAQ entries and logs one AiCall without the visitor's words", async () => {
    const { service, answer, calls } = setup();
    const res = await service.chat(ask("Is it free?"), "1.1.1.1");
    expect(res).toMatchObject({ reply: "Yes, it's free.", answered: true });
    expect(answer).toHaveBeenCalledWith(expect.objectContaining({ retrieved: [FREE] }));
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(calls)).not.toContain("Is it free");
    expect(calls[0]).toMatchObject({ data: { type: "SUPPORT_CHAT", success: true } });
  });

  it("removes emails and phone numbers before searching, asking the model or collecting the question", async () => {
    const { service, search, answer, record } = setup({ model: { reply: "", noAnswer: true } });
    await service.chat(
      {
        message: "mail asha@example.com or call +91 98765 43210 about refunds?",
        history: [{ role: "user", text: "my email is bob@x.org, is it free?" }],
      },
      "1.1.1.1",
    );
    expect(search).toHaveBeenCalledWith("mail or call about refunds?", 6, {
      context: "my email is , is it free?",
      contextWeight: 0.3,
    });
    expect(answer).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "mail or call about refunds?",
        history: [{ role: "user", text: "my email is , is it free?" }],
      }),
    );
    expect(record).toHaveBeenCalledWith("mail or call about refunds?");
  });

  it("says it isn't sure, without a model call or a log entry, when only personal details were sent", async () => {
    const { service, answer, record } = setup();
    expect((await service.chat(ask("asha@example.com"), "1.1.1.1")).answered).toBe(false);
    expect(answer).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("turns the model's NO_ANSWER into the not-sure reply, answered false", async () => {
    const { service, record } = setup({ model: { reply: "", noAnswer: true } });
    expect(await service.chat(ask("does it work with my fitbit?"), "1.1.1.1")).toEqual({
      reply: SUPPORT_REPLIES.notSure,
      answered: false,
      suggestions: [],
    });
    // The unanswered question is collected for the team.
    expect(record).toHaveBeenCalledWith("does it work with my fitbit?");
  });

  it("keeps only follow-ups that are real FAQ questions, case-insensitively, at most three", async () => {
    const { service } = setup({
      model: { followUps: ["how much is premium?", "Made up question?", "How do I cancel?"] },
    });
    const res = await service.chat(ask("Is it free?"), "1.1.1.1");
    expect(res.suggestions).toEqual(["How much is Premium?", "How do I cancel?"]);
  });

  it("falls back to the other search matches when the model gives no usable follow-ups", async () => {
    const { service } = setup({ matches: [FREE, PRICE, CANCEL] });
    const res = await service.chat(ask("Is it free?"), "1.1.1.1");
    expect(res.suggestions).toEqual(["How much is Premium?", "How do I cancel?"]);
  });

  it("nothing retrieved from the FAQ means not sure and no model call", async () => {
    const { service, answer, record } = setup({ matches: [] });
    expect(await service.chat(ask("flurbo zibble"), "1.1.1.1")).toEqual({
      reply: SUPPORT_REPLIES.notSure,
      answered: false,
      suggestions: [],
    });
    expect(answer).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledWith("flurbo zibble");
  });

  it("answers greetings, thanks and off-topic questions without searching or calling the model", async () => {
    const { service, search, answer, record } = setup();
    expect((await service.chat(ask("Hello!"), "1.1.1.1")).reply).toBe(SUPPORT_REPLIES.greeting);
    expect((await service.chat(ask("thanks"), "1.1.1.1")).reply).toBe(SUPPORT_REPLIES.thanks);
    expect(
      (await service.chat(ask("write a python function for a linked list"), "1.1.1.1")).reply,
    ).toBe(SUPPORT_REPLIES.offTopic);
    expect(search).not.toHaveBeenCalled();
    expect(answer).not.toHaveBeenCalled();
    // Small talk and off-topic questions aren't FAQ gaps, so they aren't collected.
    expect(record).not.toHaveBeenCalled();
  });

  it("searches with the previous question as context: strong for a follow-up, weak for a new question", async () => {
    const history = [
      { role: "user" as const, text: "Does FITR8 work on iPhone?" },
      { role: "assistant" as const, text: "Yes." },
    ];
    const followUp = setup();
    await followUp.service.chat(ask("and on Android?", history), "1.1.1.1");
    expect(followUp.search).toHaveBeenCalledWith("and on Android?", 6, {
      context: "Does FITR8 work on iPhone?",
      contextWeight: 0.8,
    });

    const fresh = setup();
    await fresh.service.chat(ask("how do I delete my account forever", history), "1.1.1.1");
    expect(fresh.search).toHaveBeenCalledWith("how do I delete my account forever", 6, {
      context: "Does FITR8 work on iPhone?",
      contextWeight: 0.3,
    });

    const first = setup();
    await first.service.chat(ask("and on Android?"), "1.1.1.1");
    expect(first.search).toHaveBeenCalledWith("and on Android?", 6, {});
  });

  it("sends questions about FITR8 to the FAQ even when they use programming or money words", async () => {
    const { service, search } = setup({ limit: 10 });
    for (const q of [
      "give me a program",
      "is there a promo code",
      "hi there",
      "thank you so much",
    ]) {
      await service.chat(ask(q), "1.1.1.1");
    }
    expect(search.mock.calls.map((c) => c[0])).toEqual([
      "give me a program",
      "is there a promo code",
    ]);
    expect(isOffTopicForSupport("write a python function for a linked list")).toBe(true);
    expect(isOffTopicForSupport("is there an api for the app")).toBe(false);
  });

  it("when the model fails (rate limit, outage) answers from the best keyword match and logs the failure", async () => {
    const { service, calls, record } = setup({ fails: true, matches: [FREE, PRICE] });
    const res = await service.chat(ask("Is it free?"), "1.1.1.1");
    expect(record).not.toHaveBeenCalled();
    expect(res).toEqual({ reply: FREE.answer, answered: true, suggestions: [PRICE.question] });
    expect(calls[0]).toMatchObject({ data: { success: false, error: "model down" } });
  });

  it("allows SUPPORT_DAILY_LIMIT questions per IP per day, then 429; other IPs and the next day are fine", async () => {
    const { service } = setup({ limit: 2 });
    const t0 = 1_700_000_000_000;
    await service.chat(ask("Is it free?"), "1.1.1.1", t0);
    await service.chat(ask("Is it free?"), "1.1.1.1", t0 + 1000);
    await expect(service.chat(ask("Is it free?"), "1.1.1.1", t0 + 2000)).rejects.toMatchObject({
      status: 429,
    });
    await expect(service.chat(ask("Is it free?"), "2.2.2.2", t0 + 2000)).resolves.toBeTruthy();
    await expect(
      service.chat(ask("Is it free?"), "1.1.1.1", t0 + 25 * 60 * 60 * 1000),
    ).resolves.toBeTruthy();
  });
});
