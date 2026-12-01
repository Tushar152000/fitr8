import type { AiResult } from "../extraction/types.js";

export interface SupportFact {
  question: string;
  answer: string;
}

export interface SupportTurn {
  role: "user" | "assistant";
  text: string;
}

/** What the model decided: an answer (with questions the visitor may ask next), or "not in the FAQ". */
export interface SupportModelReply {
  reply: string;
  /** Follow-up questions the model suggests; the caller keeps only those that are real FAQ questions. */
  followUps: string[];
  noAnswer: boolean;
}

/**
 * Writes the website support bot's reply. Behind a port so the vendor can change (or be mocked)
 * without touching the support module, like FOOD_EXTRACTOR.
 *
 * RAG (2026-12-01, user: "answer from the FAQ only"): the support module retrieves the FAQ entries
 * that fit the question (keywords + `embed` meaning search) and the model sees only those.
 */
export interface SupportAnswerer {
  readonly name: string;
  /**
   * Turns texts into vectors for the meaning half of retrieval, one per text, same order. Absent on
   * the mock, which retrieves by keywords only.
   */
  embed?(texts: string[]): Promise<number[][]>;
  answer(input: {
    /** The FAQ entries retrieved for this question, best first (never empty). */
    retrieved: SupportFact[];
    history: SupportTurn[];
    message: string;
  }): Promise<AiResult<SupportModelReply>>;
}

export const SUPPORT_ANSWERER = Symbol("SUPPORT_ANSWERER");
