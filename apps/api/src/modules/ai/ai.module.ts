import { Global, Module } from "@nestjs/common";
import type Anthropic from "@anthropic-ai/sdk";
import type { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import { ENV, type Env } from "../../config/config.module.js";
import { ANTHROPIC, createAnthropic } from "./anthropic.client.js";
import { ClaudeExtractor } from "./extraction/claude.extractor.js";
import { GeminiExtractor } from "./extraction/gemini.extractor.js";
import { MockExtractor } from "./extraction/mock.extractor.js";
import { OpenAiExtractor } from "./extraction/openai.extractor.js";
import { RoutedExtractor } from "./extraction/routed.extractor.js";
import { FOOD_EXTRACTOR, type FoodExtractor } from "./extraction/types.js";
import { GEMINI, createGemini } from "./gemini.client.js";
import { AI_MODELS } from "./models.js";
import { OPENAI, createOpenAI } from "./openai.client.js";
import { ChatSupportAnswerer, GEMINI_OPENAI_BASE_URL } from "./support/chat.answerer.js";
import { MockSupportAnswerer } from "./support/mock.answerer.js";
import { SUPPORT_ANSWERER } from "./support/types.js";

/**
 * Model access. The only module that knows a vendor SDK exists. AI_PROVIDER picks Claude or OpenAI;
 * `mock` swaps in deterministic fakes so dev, tests and CI run without a key. GEMINI_API_KEY, when
 * set, sends meal photos and typed meals to Gemini with the AI_PROVIDER model as the fallback.
 */
@Global()
@Module({
  providers: [
    { provide: ANTHROPIC, inject: [ENV], useFactory: createAnthropic },
    { provide: OPENAI, inject: [ENV], useFactory: createOpenAI },
    { provide: GEMINI, inject: [ENV], useFactory: createGemini },
    {
      provide: FOOD_EXTRACTOR,
      inject: [ANTHROPIC, OPENAI, GEMINI],
      useFactory: (
        anthropic: Anthropic | null,
        openai: OpenAI | null,
        gemini: GoogleGenAI | null,
      ) => {
        const main: FoodExtractor = anthropic
          ? new ClaudeExtractor(anthropic, AI_MODELS.anthropic.extraction)
          : openai
            ? new OpenAiExtractor(openai, AI_MODELS.openai.extraction)
            : new MockExtractor();
        if (!gemini) return main;
        return new RoutedExtractor(
          {
            photo: new GeminiExtractor(gemini, AI_MODELS.gemini.mealPhoto),
            text: new GeminiExtractor(gemini, AI_MODELS.gemini.mealText),
          },
          main,
        );
      },
    },
    {
      provide: SUPPORT_ANSWERER,
      inject: [ENV],
      // The website help bot: Gemini when GEMINI_API_KEY and SUPPORT_GEMINI_MODEL are set; else OpenAI
      // on the main key when AI_PROVIDER=openai; else the keyword mock. Its own client: free-tier and
      // chat limits answer 429 fast, so one retry, then the bot falls back to keyword matches.
      useFactory: (env: Env) => {
        if (env.GEMINI_API_KEY && env.SUPPORT_GEMINI_MODEL) {
          const gemini = new OpenAI({
            apiKey: env.GEMINI_API_KEY,
            baseURL: GEMINI_OPENAI_BASE_URL,
            maxRetries: 1,
            timeout: 30_000,
          });
          return new ChatSupportAnswerer(
            gemini,
            env.SUPPORT_GEMINI_MODEL,
            "gemini",
            AI_MODELS.gemini.supportEmbedding,
          );
        }
        if (env.AI_PROVIDER === "openai" && env.OPENAI_API_KEY) {
          const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY, maxRetries: 1, timeout: 30_000 });
          return new ChatSupportAnswerer(
            openai,
            AI_MODELS.openai.support,
            "openai",
            AI_MODELS.openai.supportEmbedding,
          );
        }
        return new MockSupportAnswerer();
      },
    },
  ],
  exports: [ANTHROPIC, OPENAI, FOOD_EXTRACTOR, SUPPORT_ANSWERER],
})
export class AiModule {}
