import type OpenAI from "openai";
import { SUPPORT_SYSTEM_PROMPT, supportKnowledgeBlock, supportVisitorPrompt } from "./prompt.js";
import { parseSupportReply } from "./reply.js";
import type { SupportAnswerer, SupportFact, SupportTurn } from "./types.js";

/** Google's OpenAI-compatible endpoint: the `openai` SDK talks to Gemini with a Gemini API key. */
export const GEMINI_OPENAI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/";

/**
 * The website support bot on Gemini (the free tier is enough for a help chat; docs/CHATBOT.md).
 * Uses Chat Completions, which is what Gemini's compatibility layer supports. The whole FAQ goes in
 * the system message, so the model finds the answer itself and can say NO_ANSWER.
 */
export class GeminiSupportAnswerer implements SupportAnswerer {
  readonly name = "gemini";
  readonly grounding = "all" as const;

  constructor(
    private readonly client: Pick<OpenAI, "chat">,
    private readonly model: string,
  ) {}

  async answer({
    knowledge,
    history,
    message,
  }: {
    knowledge: SupportFact[];
    matches: SupportFact[];
    history: SupportTurn[];
    message: string;
  }) {
    const started = Date.now();
    const res = await this.client.chat.completions.create({
      model: this.model,
      temperature: 0.2,
      // Room for a thinking model's reasoning as well as the short answer.
      max_tokens: 2_000,
      messages: [
        {
          role: "system",
          content: `${SUPPORT_SYSTEM_PROMPT}\n\n${supportKnowledgeBlock(knowledge)}`,
        },
        ...history.map((t) => ({ role: t.role, content: t.text })),
        { role: "user" as const, content: supportVisitorPrompt(message) },
      ],
    });
    const choice = res.choices[0];
    if (choice?.finish_reason === "content_filter") throw new Error("The model declined to answer");
    return {
      data: parseSupportReply(choice?.message.content ?? ""),
      usage: {
        provider: this.name,
        model: res.model || this.model,
        tokensIn: res.usage?.prompt_tokens,
        tokensOut: res.usage?.completion_tokens,
        latencyMs: Date.now() - started,
      },
    };
  }
}
