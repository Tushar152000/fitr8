/**
 * Which model does which job. Set here in code, never from env: env only carries the API key
 * (and AI_PROVIDER picks the vendor). Changing a model is a reviewed code change.
 *
 * OpenAI: extraction (meal photos, labels, typed meals, reminders) on gpt-6.1-terra — built for
 * visual reasoning, half the price of Sol; the coach on gpt-6-luna — high-volume chat whose numbers
 * come from tools. Extraction runs at low effort (perception), the coach at medium.
 *
 * The website help bot (docs/CHATBOT.md): Gemini when GEMINI_API_KEY and SUPPORT_GEMINI_MODEL are set
 * (the model ID is env because Google renames them often); else, with AI_PROVIDER=openai, OpenAI's
 * `support` model below on the same OPENAI_API_KEY; else the keyword mock.
 *
 * Gemini, when GEMINI_API_KEY is set (ai.module.ts), for meal photos and typed meals only:
 * - photos on gemini-3.8-flash (stable): Gemini Flash led a 2026 independent calorie-from-photo
 *   benchmark (Nutrition5k); fast and about 5x cheaper per scan than Opus. Image at high resolution.
 * - typed meals on gemini-3.5-flash-lite (stable): Google's fastest, cheapest 3.5 model; turning
 *   words into foods and portions needs no vision, and the food database prices matched items.
 * Both at thinking LOW. The AI_PROVIDER model answers when Gemini fails.
 */
export const AI_MODELS = {
  anthropic: { extraction: "claude-opus-5-5", coach: "claude-opus-5-5", coachEffort: "medium" },
  openai: {
    extraction: "gpt-6.1-terra",
    coach: "gpt-6-luna",
    coachEffort: "medium",
    support: "gpt-6-luna",
    /** The help bot's retrieval vectors (RAG over the FAQ). */
    supportEmbedding: "text-embedding-3-small",
  },
  gemini: {
    mealPhoto: "gemini-3.8-flash",
    mealText: "gemini-3.5-flash-lite",
    /** The help bot's retrieval vectors when it runs on Gemini. */
    supportEmbedding: "gemini-embedding-001",
  },
} as const;
