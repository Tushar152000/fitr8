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
 * compatibility layer, or OpenAI with the main OPENAI_API_KEY. Only the FAQ entries retrieved for
 * the question go in the system message (RAG); the model answers from them or says NO_ANSWER.
 * `embed` uses the same client for the retrieval vectors.
 */
export class ChatSupportAnswerer implements SupportAnswerer {
  constructor(
    private readonly client: Pick<OpenAI, "chat" | "embeddings">,
    private readonly model: string,
    readonly name: SupportVendor,
    private readonly embeddingModel?: string,
  ) {}

  async embed(texts: string[]): Promise<number[][]> {
    if (!this.embeddingModel) throw new Error("No embedding model for the help bot");
    const res = await this.client.embeddings.create({ model: this.embeddingModel, input: texts });
    return [...res.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
  }

  async answer({
    retrieved,
    history,
    message,
  }: {
    retrieved: SupportFact[];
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
          content: `${SUPPORT_SYSTEM_PROMPT}\n\n${supportKnowledgeBlock(retrieved)}`,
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
