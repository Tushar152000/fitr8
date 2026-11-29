import { GoogleGenAI } from "@google/genai";
import type { Env } from "../../config/config.module.js";

export const GEMINI = Symbol("GEMINI");

/**
 * The Gemini client, or null without GEMINI_API_KEY. Independent of AI_PROVIDER: when the key is
 * set, meal photos and typed meals go to Gemini and everything else stays on AI_PROVIDER (ai.module.ts).
 */
export function createGemini(env: Env): GoogleGenAI | null {
  if (!env.GEMINI_API_KEY) return null;
  return new GoogleGenAI({
    apiKey: env.GEMINI_API_KEY,
    // A meal scan or typed meal is interactive: fail fast and let the fallback model answer instead of waiting.
    httpOptions: { timeout: 45_000, retryOptions: { attempts: 2 } },
  });
}
