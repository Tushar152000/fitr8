import { Global, Module } from "@nestjs/common";
import type Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { ENV, type Env } from "../../config/config.module.js";
import { ANTHROPIC, createAnthropic } from "./anthropic.client.js";
import { ClaudeExtractor } from "./extraction/claude.extractor.js";
import { MockExtractor } from "./extraction/mock.extractor.js";
import { OpenAiExtractor } from "./extraction/openai.extractor.js";
import { FOOD_EXTRACTOR } from "./extraction/types.js";
import { AI_MODELS } from "./models.js";
import { OPENAI, createOpenAI } from "./openai.client.js";
import { GEMINI_OPENAI_BASE_URL, GeminiSupportAnswerer } from "./support/gemini.answerer.js";
import { MockSupportAnswerer } from "./support/mock.answerer.js";
import { SUPPORT_ANSWERER } from "./support/types.js";

/**
 * Model access. The only module that knows a vendor SDK exists. AI_PROVIDER picks Claude or OpenAI;
 * `mock` swaps in deterministic fakes so dev, tests and CI run without a key.
 */
@Global()
@Module({
  providers: [
    { provide: ANTHROPIC, inject: [ENV], useFactory: createAnthropic },
    { provide: OPENAI, inject: [ENV], useFactory: createOpenAI },
    {
      provide: FOOD_EXTRACTOR,
      inject: [ANTHROPIC, OPENAI],
      useFactory: (anthropic: Anthropic | null, openai: OpenAI | null) => {
        if (anthropic) return new ClaudeExtractor(anthropic, AI_MODELS.anthropic.extraction);
        if (openai) return new OpenAiExtractor(openai, AI_MODELS.openai.extraction);
        return new MockExtractor();
      },
    },
    {
      provide: SUPPORT_ANSWERER,
      inject: [ENV],
      // The website help bot has its own model: Gemini (free tier is fine) when GEMINI_API_KEY is set,
      // else the keyword mock. It never follows AI_PROVIDER (that is photo scans and the coach).
      useFactory: (env: Env) => {
        if (!env.GEMINI_API_KEY) return new MockSupportAnswerer();
        const client = new OpenAI({
          apiKey: env.GEMINI_API_KEY,
          baseURL: GEMINI_OPENAI_BASE_URL,
          // Free-tier limits answer 429 fast: one retry, then the bot falls back to keyword matches.
          maxRetries: 1,
          timeout: 30_000,
        });
        return new GeminiSupportAnswerer(client, env.SUPPORT_GEMINI_MODEL!);
      },
    },
  ],
  exports: [ANTHROPIC, OPENAI, FOOD_EXTRACTOR, SUPPORT_ANSWERER],
})
export class AiModule {}
