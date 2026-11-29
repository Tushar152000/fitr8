import { z } from "zod";

/** POST /api/coach/chat — one user turn. Omit conversationId to start a new conversation. */
export const CoachChatSchema = z.object({
  conversationId: z.string().min(1).max(64).optional(),
  message: z.string().trim().min(1).max(2000),
});
export type CoachChatInput = z.infer<typeof CoachChatSchema>;

/**
 * Server-sent events streamed back by POST /api/coach/chat (`text/event-stream`, one JSON object per `data:` line).
 * Clients render `text` deltas as they arrive and show `tool` events as small status chips.
 */
/**
 * Something a tool made that the app shows as a card in the chat (2026-11-28). Cards are stored with
 * the reply, so a reopened chat shows them too.
 * - `meal_draft`: the meal `draft_meal` prepared, with "Review & log" → the meal's review screen.
 *   `status` PENDING / ANALYZING = still being read; READY = waiting for the user; CONFIRMED = logged.
 *   In a reopened chat the card carries the meal's current state.
 * - `water_logged`: water the coach logged, with the day's total.
 * - `weigh_in`: a weigh-in the coach saved, with the change since the previous one.
 */
export interface CoachMealDraftCard {
  kind: "meal_draft";
  mealId: string;
  mealType: string;
  status: string;
  kcal: number | null;
  items: { name: string; kcal: number | null }[];
}
export interface CoachWaterCard {
  kind: "water_logged";
  ml: number;
  consumedMl: number;
  targetMl: number;
}
export interface CoachWeighInCard {
  kind: "weigh_in";
  weightKg: number;
  /** Change from the previous weigh-in (kg, 1 dp), null for the first one. */
  changeKg: number | null;
  waistCm: number | null;
}
export type CoachCard = CoachMealDraftCard | CoachWaterCard | CoachWeighInCard;

export type CoachStreamEvent =
  | { type: "conversation"; conversationId: string }
  | { type: "text"; delta: string }
  | {
      type: "tool";
      id: string;
      name: string;
      label: string;
      status: "running" | "done" | "error";
      /** On "done", when the tool made something to show (see CoachCard). */
      card?: CoachCard;
    }
  /** Follow-up questions the coach offers, sent once before `done` (tap = send it). */
  | { type: "suggestions"; items: string[] }
  /** `messageId`: the reply's id as GET /coach/conversations/:id lists it (for feedback).
   *  `left`: messages the user can still send today (after this one). */
  | { type: "done"; messageId: string; left?: number }
  | { type: "error"; message: string };

/** A message as shown in the chat UI (tool plumbing and thinking are stripped). */
export interface CoachMessageView {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** Labels of the tools the coach used for this reply, e.g. "Checked today's meals". */
  actions: string[];
  /** Cards the coach's tools made for this reply (assistant only). */
  cards: CoachCard[];
  /** Follow-up questions offered after this reply; only on the conversation's last reply. */
  suggestions: string[];
  /** The user's rating of this reply (assistant only). */
  feedback: CoachFeedbackRating | null;
  createdAt: string;
}

export type CoachFeedbackRating = "up" | "down";

/** POST /api/coach/messages/:id/feedback — rate a reply; null clears the rating. */
export const CoachFeedbackSchema = z.object({
  rating: z.enum(["up", "down"]).nullable(),
});
export type CoachFeedbackInput = z.infer<typeof CoachFeedbackSchema>;

export interface CoachConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
}

export interface CoachConversationView extends CoachConversationSummary {
  messages: CoachMessageView[];
}

/** GET /api/coach/memories — a lasting fact the coach keeps about the user (DELETE /api/coach/memories/:id). */
export interface CoachMemoryView {
  id: string;
  text: string;
  createdAt: string;
}
