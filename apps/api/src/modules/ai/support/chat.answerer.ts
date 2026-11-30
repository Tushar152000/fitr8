import type OpenAI from "openai";
import { SUPPORT_SYSTEM_PROMPT, supportKnowledgeBlock, supportVisitorPrompt } from "./prompt.js";
import { parseSupportReply } from "./reply.js";
import type { SupportAnswerer, SupportFact, SupportTurn } from "./types.js";

/** Google's OpenAI-compatible endpoint: the `openai` SDK talks to Gemini with a Gemini API key. */
export const GEMINI_OPENAI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/";

/** Which vendor serves the help bot; both speak Chat Completions through the `openai` SDK. */
export type SupportVendor = "gemini" | "openai";

/**
 * The website support bot over Chat Completions (docs/CHATBOT.md): Gemini through Google's
 * compatibility layer, or OpenAI with the main OPENAI_API_KEY. The whole FAQ goes in the system
 * message, so the model finds the answer itself and can say NO_ANSWER.
 */
export class ChatSupportAnswerer implements SupportAnswerer {
  constructor(
    private readonly client: Pick<OpenAI, "chat">,
    private readonly model: string,
    readonly name: SupportVendor,
  ) {}

  readonly grounding = "all" as const;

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
      // OpenAI's reasoning models take no temperature and count reasoning in max_completion_tokens;
      // low effort keeps a help answer quick. Gemini's layer takes the classic knobs.
      ...(this.name === "openai"
        ? { reasoning_effort: "low" as const, max_completion_tokens: 2_000 }
        : { temperature: 0.2, max_tokens: 2_000 }),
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
