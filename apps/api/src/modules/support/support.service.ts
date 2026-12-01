import { Inject, Injectable, Logger } from "@nestjs/common";
import type { SupportChatInput, SupportChatReply } from "@fitr8/contracts";
import { AppError } from "../../common/errors.js";
import { InjectEnv, type Env } from "../../config/config.module.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { SUPPORT_ANSWERER, type SupportAnswerer } from "../ai/index.js";
import { isOffTopic } from "../coach/scope.js";
import { redact, sanitizeQuestion } from "./question-log.js";
import { SupportFaqService } from "./support-faq.service.js";
import { SupportQuestionsService } from "./support-questions.service.js";
import { SupportRetriever } from "./support-retriever.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const EMAIL = "askfitr8@gmail.com";
const MAX_SUGGESTIONS = 3;

export const SUPPORT_REPLIES = {
  greeting:
    "Hi! I'm the FITR8 help assistant. Ask me anything about FITR8: how it works, the Premium plan, " +
    "your data or your account.",
  thanks: "You're welcome! Ask me anything else about FITR8.",
  offTopic:
    "I can only help with questions about FITR8: how it works, plans and pricing, your data and " +
    "your account. What would you like to know?",
  notSure: `I'm not sure about that one. Chat with the team on WhatsApp (the button below) or email us at ${EMAIL}.`,
  unavailable: `I can't answer right now. Please try again in a moment, or email us at ${EMAIL}.`,
} as const;

const GREETING =
  /^(hi+|hello+|hey+|hola|namaste|namaskar|yo|good (morning|afternoon|evening)|who are you|what can you do|help)\b[\s,!.?]*((there|fitr8|team|ji|bro|sir|ma'?am|everyone|all)\b)?[\s!.?]*$/i;
const THANKS =
  /^(thanks?( you)?( so much)?|thank u|thx|ty|ok(ay)?|cool|great|nice|got it|bye|shukriya|dhanyavaad)\b[\s,!.?]*((a lot|again|fitr8|bro|ji)\b)?[\s!.?]*$/i;

/**
 * Visitor words about FITR8 itself (plans, devices, accounts) that the coach's off-topic check knows
 * as programming or money words: "give me a program", "is there a promo code", "can I invest less".
 * Any of these sends the question to the FAQ instead of the off-topic reply.
 */
const SUPPORT_TOPIC =
  /\b(app|premium|pro|price|cost|pay\w*|subscri\w*|trial|free|refund|cancel|discount|promo|coupon|referral|offer|student|account|sign|login|data|privacy|delete|download|install|iphone|ios|android|phone|website|web|program(me)?s?|routine|reminders?|notifications?|health|watch|support|contact)\b/i;

/** Clearly not a FITR8 question: the coach's off-topic signals, minus anything about the app. */
export const isOffTopicForSupport = (message: string) =>
  isOffTopic(message) && !SUPPORT_TOPIC.test(message);

const reply = (text: string, answered: boolean, suggestions: string[] = []): SupportChatReply => ({
  reply: text,
  answered,
  suggestions,
});

/**
 * The website support bot (docs/CHATBOT.md). RAG (2026-12-01): `SupportRetriever` finds the FAQ
 * entries that fit the question (keywords + meaning), the model answers from those only or says it
 * can't (NO_ANSWER), which the widget turns into "chat on WhatsApp / send this to the team". Nothing
 * retrieved means no model call at all. Small talk and off-topic questions are answered without a
 * model call. The mock answers with the best keyword match; questions it can't answer are collected for the team
 * (`SupportQuestionsService`, sanitised, no visitor identity); if the model fails, the best match is used too. Nothing is stored except an `AiCall` row (no visitor text).
 * Abuse limits: SUPPORT_DAILY_LIMIT per IP (in memory, per process, like the global throttler), the
 * strict per-minute rate limit on the route, and input size caps.
 */
@Injectable()
export class SupportService {
  private readonly logger = new Logger(SupportService.name);
  /** Question times per client IP within the last day. */
  private readonly recent = new Map<string, number[]>();

  constructor(
    @InjectEnv() private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly faqs: SupportFaqService,
    private readonly questions: SupportQuestionsService,
    private readonly retriever: SupportRetriever,
    @Inject(SUPPORT_ANSWERER) private readonly answerer: SupportAnswerer,
  ) {}

  async chat(input: SupportChatInput, ip: string, now = Date.now()): Promise<SupportChatReply> {
    this.claimSlot(ip, now);
    const raw = input.message;

    if (GREETING.test(raw)) return reply(SUPPORT_REPLIES.greeting, true);
    if (THANKS.test(raw)) return reply(SUPPORT_REPLIES.thanks, true);
    if (isOffTopicForSupport(raw)) return reply(SUPPORT_REPLIES.offTopic, true);

    // From here on only the cleaned text is used (searched, sent to the model, collected): emails,
    // web addresses and phone numbers a visitor typed never leave this method.
    const clean = sanitizeQuestion(raw);
    if (!clean) return reply(SUPPORT_REPLIES.notSure, false);
    const message = clean.question;
    const history = input.history
      .map((t) => ({ ...t, text: redact(t.text) }))
      .filter((t) => t.text);

    // Retrieve the FAQ entries for this question; the previous question joins at a lower weight
    // ("and on Android?", "is that free?"). Nothing relevant → not sure, no model call.
    const last = [...history].reverse().find((t) => t.role === "user")?.text;
    const matches = await this.retriever.retrieve(message, last);
    if (!matches.length) {
      await this.questions.record(message);
      return reply(SUPPORT_REPLIES.notSure, false);
    }

    const knowledge = await this.faqs.all();
    const started = Date.now();
    try {
      const { data, usage } = await this.answerer.answer({ retrieved: matches, history, message });
      await this.logCall(usage, true);
      if (data.noAnswer || !data.reply) {
        await this.questions.record(message);
        return reply(SUPPORT_REPLIES.notSure, false);
      }
      return reply(data.reply, true, this.suggestions(data.followUps, matches, knowledge));
    } catch (err) {
      this.logger.error({ err }, "support answer failed");
      await this.logCall(
        { provider: this.answerer.name, model: "unknown", latencyMs: Date.now() - started },
        false,
        err,
      );
      // A free-tier model can rate-limit us: answer from the best keyword match instead of an error.
      const best = matches[0];
      if (best) return reply(best.answer, true, this.suggestions([], matches, knowledge));
      throw new AppError(502, SUPPORT_REPLIES.unavailable);
    }
  }

  /**
   * Follow-up chips: the model's suggestions that are real FAQ questions (so each one is answerable),
   * else the other search matches. Never the question just answered.
   */
  private suggestions(
    followUps: string[],
    matches: { question: string }[],
    knowledge: { question: string }[],
  ): string[] {
    const real = new Map(knowledge.map((f) => [f.question.toLowerCase(), f.question]));
    const fromModel = followUps.flatMap((q) => real.get(q.toLowerCase()) ?? []);
    const pool = fromModel.length ? fromModel : matches.slice(1).map((m) => m.question);
    return [...new Set(pool)].slice(0, MAX_SUGGESTIONS);
  }

  private logCall(
    usage: {
      provider: string;
      model: string;
      tokensIn?: number;
      tokensOut?: number;
      latencyMs: number;
    },
    success: boolean,
    err?: unknown,
  ) {
    return this.prisma.aiCall.create({
      data: {
        type: "SUPPORT_CHAT",
        provider: usage.provider,
        model: usage.model,
        tokensIn: usage.tokensIn,
        tokensOut: usage.tokensOut,
        latencyMs: usage.latencyMs,
        success,
        error: err ? (err instanceof Error ? err.message : String(err)).slice(0, 500) : undefined,
      },
    });
  }

  /** Counts this question against the IP's daily budget, or throws 429 when it's used up. */
  private claimSlot(ip: string, now: number) {
    const since = now - DAY_MS;
    const times = (this.recent.get(ip) ?? []).filter((t) => t > since);
    if (times.length >= this.env.SUPPORT_DAILY_LIMIT) {
      this.recent.set(ip, times);
      throw new AppError(
        429,
        `You've asked a lot of questions today. Please try again tomorrow, or email us at ${EMAIL}.`,
      );
    }
    times.push(now);
    this.recent.set(ip, times);
    // Keep the map from growing forever: drop IPs with nothing in the window.
    if (this.recent.size > 10_000) {
      for (const [key, list] of this.recent) {
        if (!list.some((t) => t > since)) this.recent.delete(key);
      }
    }
  }
}
