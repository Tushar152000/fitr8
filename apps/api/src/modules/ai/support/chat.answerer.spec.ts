import { describe, expect, it, vi } from "vitest";
import { ChatSupportAnswerer, type SupportVendor } from "./chat.answerer.js";

const KNOWLEDGE = [{ question: "Is FITR8 free?", answer: "Yes, you can start free." }];

function setup(content: string | null, finish = "stop", vendor: SupportVendor = "gemini") {
  const create = vi.fn(async () => ({
    model: "gemini-test",
    choices: [{ finish_reason: finish, message: { content } }],
    usage: { prompt_tokens: 900, completion_tokens: 30 },
  }));
  const answerer = new ChatSupportAnswerer(
    { chat: { completions: { create } } } as never,
    "m-1",
    vendor,
  );
  return { answerer, create };
}

describe("ChatSupportAnswerer", () => {
  it("sends the whole FAQ in the system message and the visitor's words as data, with the history between", async () => {
    const { answerer, create } = setup("Yes, you can start free.");
    await answerer.answer({
      knowledge: KNOWLEDGE,
      matches: [],
      history: [{ role: "user", text: "hi there" }],
      message: "is it free",
    });
    const req = (
      create.mock.calls[0] as unknown as [
        { model: string; messages: { role: string; content: string }[] },
      ]
    )[0];
    expect(req.model).toBe("m-1");
    expect(req.messages.map((m) => m.role)).toEqual(["system", "user", "user"]);
    expect(req.messages[0]!.content).toContain("Q: Is FITR8 free?");
    expect(req.messages[0]!.content).toContain("NO_ANSWER");
    expect(req.messages[2]!.content).toBe("<visitor>\nis it free\n</visitor>");
  });

  it("returns the parsed reply, follow-ups and token usage", async () => {
    const { answerer } = setup("Yes, you can start free.\nFOLLOW_UPS: How much is Premium?");
    const res = await answerer.answer({
      knowledge: KNOWLEDGE,
      matches: [],
      history: [],
      message: "free?",
    });
    expect(res.data).toEqual({
      reply: "Yes, you can start free.",
      followUps: ["How much is Premium?"],
      noAnswer: false,
    });
    expect(res.usage).toMatchObject({
      provider: "gemini",
      model: "gemini-test",
      tokensIn: 900,
      tokensOut: 30,
    });
  });

  it("reads NO_ANSWER and an empty reply as no answer, and refuses a filtered one", async () => {
    const run = (c: string | null, f = "stop") =>
      setup(c, f).answerer.answer({
        knowledge: KNOWLEDGE,
        matches: [],
        history: [],
        message: "x?",
      });
    expect((await run("NO_ANSWER")).data.noAnswer).toBe(true);
    expect((await run(null)).data.noAnswer).toBe(true);
    await expect(run("blocked", "content_filter")).rejects.toThrow(/declined/);
  });

  it("sends each vendor the knobs it accepts", async () => {
    const ask = async (vendor: SupportVendor) => {
      const { answerer, create } = setup("ok", "stop", vendor);
      const res = await answerer.answer({
        knowledge: KNOWLEDGE,
        matches: [],
        history: [],
        message: "x?",
      });
      return { req: (create.mock.calls[0] as unknown as [Record<string, unknown>])[0], res };
    };
    const gemini = await ask("gemini");
    expect(gemini.req).toMatchObject({ temperature: 0.2, max_tokens: 2_000 });
    const openai = await ask("openai");
    expect(openai.req).toMatchObject({ reasoning_effort: "low", max_completion_tokens: 2_000 });
    expect(openai.req).not.toHaveProperty("temperature");
    expect(openai.req).not.toHaveProperty("max_tokens");
    expect(openai.res.usage.provider).toBe("openai");
  });
});
