import { Global, Module } from "@nestjs/common";
import type Anthropic from "@anthropic-ai/sdk";
import type { GoogleGenAI } from "@google/genai";
import type OpenAI from "openai";
import { ENV } from "../../config/config.module.js";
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
  ],
  exports: [ANTHROPIC, OPENAI, FOOD_EXTRACTOR],
})
export class AiModule {}
