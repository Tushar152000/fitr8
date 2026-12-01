import { z } from "zod";

/** Longest question the website support bot accepts, and the most earlier turns it is sent. */
export const SUPPORT_MESSAGE_MAX = 500;
export const SUPPORT_HISTORY_MAX = 6;

/**
 * The website support bot (POST /api/support/chat, no sign-in). `history` is the last few turns of
 * the visitor's open chat, so a follow-up like "and on Android?" makes sense; nothing is stored.
 */
export const SupportChatSchema = z.object({
  message: z
    .string()
    .trim()
    .min(2, "Ask a question so we can help.")
    .max(SUPPORT_MESSAGE_MAX, "Please keep your question a little shorter."),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string().trim().min(1).max(1500),
      }),
    )
    .max(SUPPORT_HISTORY_MAX)
    .default([]),
});

/**
 * `answered: false` means the bot had no answer: the widget then offers to send the question to the
 * team. `suggestions` are real FAQ questions the visitor may want next (tap to ask).
 */
export interface SupportChatReply {
  reply: string;
  answered: boolean;
  suggestions: string[];
}

export type SupportChatInput = z.infer<typeof SupportChatSchema>;

// ── Unanswered questions (admin: /admin/support) ───────────────────────────

export const SUPPORT_QUESTION_STATUSES = ["OPEN", "ANSWERED", "IGNORED"] as const;
export type SupportQuestionStatus = (typeof SUPPORT_QUESTION_STATUSES)[number];

/** GET /api/admin/support/questions?status=&page= */
export const SupportQuestionsQuerySchema = z.object({
  status: z.enum(SUPPORT_QUESTION_STATUSES).default("OPEN"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export type SupportQuestionsQuery = z.infer<typeof SupportQuestionsQuerySchema>;

/** PATCH /api/admin/support/questions/:id */
export const SupportQuestionUpdateSchema = z.object({ status: z.enum(SUPPORT_QUESTION_STATUSES) });
export type SupportQuestionUpdateInput = z.infer<typeof SupportQuestionUpdateSchema>;

export interface AdminSupportQuestionDto {
  id: string;
  question: string;
  /** How many times visitors asked it. */
  count: number;
  status: SupportQuestionStatus;
  firstAskedAt: string;
  lastAskedAt: string;
}

export interface AdminSupportQuestionsDto {
  items: AdminSupportQuestionDto[];
  page: number;
  pages: number;
  /** Questions in the requested status. */
  total: number;
  /** Open questions overall, for the menu and the admin home. */
  open: number;
}

/**
 * WhatsApp support (2026-12-01, user): "Chat with us" in the app and on the website opens a
 * WhatsApp chat with the team. `wa.me` opens the WhatsApp app when installed, else WhatsApp Web.
 */
export const SUPPORT_WHATSAPP = { number: "917838725479", display: "+91 78387 25479" } as const;

/** A wa.me link to the support number, with `text` prefilled when given. */
export const whatsappSupportUrl = (text?: string) =>
  `https://wa.me/${SUPPORT_WHATSAPP.number}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
