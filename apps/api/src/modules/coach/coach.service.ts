import { Inject, Injectable, Logger } from "@nestjs/common";
import type {
  CoachCard,
  CoachConversationSummary,
  CoachConversationView,
  CoachFeedbackRating,
  CoachMessageView,
  CoachStreamEvent,
} from "@fitr8/contracts";
import type { Prisma } from "@fitr8/db";
import { AppError, notFound } from "../../common/errors.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { UsersService } from "../users/users.service.js";
import { runAgent, type AgentStep } from "./agent/agent-loop.js";
import {
  MODEL_GATEWAY,
  type BetaMessage,
  type BetaMessageParam,
  type ModelGateway,
} from "./agent/model-gateway.js";
import { COACH_SYSTEM_PROMPT } from "./coach.prompt.js";
import { CoachContext } from "./context.js";
import { FollowUpStream, splitFollowUps } from "./follow-ups.js";
import { MealsService, type CoachMealState } from "../meals/meals.service.js";
import { isOffTopic, OFF_TOPIC_REPLY } from "./scope.js";
import { BillingService } from "../billing/billing.service.js";
import { CoachToolbox } from "./tools/coach-toolbox.js";
import { TurnLock } from "./turn-lock.js";
import { OPENAI_HISTORY_LIMIT } from "./agent/openai.gateway.js";
import { UsageWindowsService } from "../usage/usage-windows.service.js";
import { proRequired } from "../billing/pro-required.js";

const SYSTEM = [
  {
    type: "text" as const,
    text: COACH_SYSTEM_PROMPT,
    cache_control: { type: "ephemeral" as const },
  },
];

export interface PreparedTurn {
  userId: string;
  conversationId: string;
  history: BetaMessageParam[];
  /** Clearly not about fitness or health: answered with OFF_TOPIC_REPLY, no model call. */
  offTopic: boolean;
  /** Messages the user can still send today after this one. */
  left: number;
  release: () => Promise<void>;
}

/**
 * Application service for the AI coach: conversations, limits, persistence and observability around
 * the agent loop. The loop itself (agent/agent-loop.ts) knows nothing about HTTP or the database.
 */
@Injectable()
export class CoachService {
  private readonly logger = new Logger(CoachService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly toolbox: CoachToolbox,
    private readonly lock: TurnLock,
    private readonly billing: BillingService,
    private readonly context: CoachContext,
    private readonly meals: MealsService,
    private readonly usage: UsageWindowsService,
    @Inject(MODEL_GATEWAY) private readonly gateway: ModelGateway,
  ) {}

  /**
   * Everything that can fail before streaming starts (so it becomes a normal JSON error):
   * daily limit, ownership, the per-conversation lock. Persists the user's message.
   *
   * The daily limit is a usage window (`usage_windows`, kind "coach"): reserved atomically here, so
   * parallel sends can't pass it, and deleting chats or changing timezone doesn't reset it. A turn
   * that never starts (unknown chat, a reply still running) gives its message back.
   */
  async prepareTurn(
    userId: string,
    input: { conversationId?: string; message: string },
  ): Promise<PreparedTurn> {
    const [timezone, { coach: limit, plan }, existing] = await Promise.all([
      this.users.timezone(userId),
      this.billing.limits(userId),
      input.conversationId
        ? this.prisma.coachConversation.findFirst({
            where: { id: input.conversationId, userId },
            select: { id: true },
          })
        : null,
    ]);
    if (limit === 0) throw proRequired("coach", "The AI coach is part of FITR8 Premium.");
    if (input.conversationId && !existing) throw notFound("Conversation");
    const window = await this.usage.reserve(userId, "coach", limit, timezone);
    if (!window) {
      throw new AppError(429, "You've reached today's coach limit. It resets at midnight.", {
        limit,
        plan,
      });
    }

    let conversationId: string;
    let release: () => Promise<void>;
    try {
      conversationId =
        existing?.id ??
        (
          await this.prisma.coachConversation.create({
            data: { userId, title: titleFrom(input.message) },
            select: { id: true },
          })
        ).id;
      const lock = await this.lock.acquire(conversationId);
      if (!lock) throw new AppError(409, "Your coach is still replying. Try again in a moment.");
      release = lock;
    } catch (err) {
      await this.usage.refund(userId, "coach");
      throw err;
    }

    try {
      // A chat created just now has no transcript to load.
      const previous = existing ? await this.transcript(conversationId) : [];
      // Volatile context goes in the new user turn (append-only), never in the cached system prompt.
      const context = await this.context.build(userId, {
        timezone,
        conversationId,
        full: previous.length === 0,
      });
      const userMessage: BetaMessageParam = {
        role: "user",
        content: [
          { type: "text", text: `<context>\n${context}\n</context>` },
          { type: "text", text: input.message },
        ],
      };
      await this.prisma.coachMessage.create({
        data: {
          conversationId,
          role: "user",
          content: userMessage.content as Prisma.InputJsonValue,
          text: input.message,
        },
      });
      const history = [
        ...previous.map(
          (m) => ({ role: m.role as "user" | "assistant", content: m.content }) as BetaMessageParam,
        ),
        userMessage,
      ];
      return {
        userId,
        conversationId,
        history,
        offTopic: isOffTopic(input.message),
        left: Math.max(0, limit - window.count),
        release,
      };
    } catch (err) {
      await Promise.all([release(), this.usage.refund(userId, "coach")]);
      throw err;
    }
  }

  /**
   * The stored transcript, oldest first. Claude gets all of it (compaction and caching need the
   * exact prefix). OpenAI only ever sees the first message and the tail (`recentHistory`), so only
   * those rows are read: a long chat no longer loads its whole history on every message.
   */
  private async transcript(conversationId: string) {
    const order = [{ createdAt: "asc" as const }, { id: "asc" as const }];
    const select = { id: true, role: true, content: true } as const;
    if (this.gateway.provider !== "openai") {
      return this.prisma.coachMessage.findMany({
        where: { conversationId },
        orderBy: order,
        select,
      });
    }
    const [first, tail] = await Promise.all([
      this.prisma.coachMessage.findFirst({ where: { conversationId }, orderBy: order, select }),
      this.prisma.coachMessage.findMany({
        where: { conversationId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: OPENAI_HISTORY_LIMIT,
        select,
      }),
    ]);
    if (!first) return [];
    tail.reverse();
    return tail.some((m) => m.id === first.id) ? tail : [first, ...tail];
  }

  /** Runs the agent for a prepared turn, streaming events. Never throws: failures become an `error` event. */
  async runTurn(turn: PreparedTurn, send: (event: CoachStreamEvent) => void, signal: AbortSignal) {
    send({ type: "conversation", conversationId: turn.conversationId });
    // The reply's id as `get` lists it: its first stored row (a reply with tool calls spans several).
    let replyId: string | null = null;
    try {
      if (turn.offTopic) {
        const reply = await this.prisma.coachMessage.create({
          data: {
            conversationId: turn.conversationId,
            role: "assistant",
            content: [{ type: "text", text: OFF_TOPIC_REPLY }],
            text: OFF_TOPIC_REPLY,
          },
          select: { id: true },
        });
        send({ type: "text", delta: OFF_TOPIC_REPLY });
        send({ type: "done", messageId: reply.id, left: turn.left });
        return;
      }
      // The reply's <follow_ups> block never reaches the screen as text: it becomes chips.
      const followUps = new FollowUpStream();
      let suggestions: string[] = [];
      const outcome = await runAgent({
        gateway: this.gateway,
        system: SYSTEM,
        tools: this.toolbox.forUser(turn.userId, turn.conversationId),
        history: turn.history,
        signal,
        onEvent: (e) => {
          if (e.type !== "text") return send(e);
          const shown = followUps.push(e.delta);
          if (shown) send({ type: "text", delta: shown });
        },
        onStep: async (step) => {
          const held = followUps.flush();
          if (held) send({ type: "text", delta: held });
          const saved = await this.persistStep(turn.conversationId, step);
          replyId ??= saved.id;
          suggestions = saved.suggestions;
        },
        onModelCall: (call) => this.recordCall(turn.userId, call),
      });

      if (outcome.status === "completed" && replyId) {
        await this.prisma.coachConversation.update({
          where: { id: turn.conversationId },
          data: { updatedAt: new Date() },
        });
        if (suggestions.length) send({ type: "suggestions", items: suggestions });
        send({ type: "done", messageId: replyId, left: turn.left });
      } else if (outcome.status === "refused") {
        send({
          type: "error",
          message: "I can't help with that one. Try asking about your meals, water or training.",
        });
      } else if (outcome.status === "failed") {
        send({ type: "error", message: "I lost my train of thought. Please ask again." });
      }
    } catch (err) {
      this.logger.error(err instanceof Error ? (err.stack ?? err.message) : String(err));
      if (!signal.aborted)
        send({
          type: "error",
          message: "Your coach is unavailable right now. Please try again shortly.",
        });
    } finally {
      await turn.release();
    }
  }

  async list(userId: string): Promise<CoachConversationSummary[]> {
    const rows = await this.prisma.coachConversation.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      take: 30,
      select: { id: true, title: true, updatedAt: true },
    });
    return rows.map((r) => ({ id: r.id, title: r.title, updatedAt: r.updatedAt.toISOString() }));
  }

  async get(userId: string, id: string): Promise<CoachConversationView> {
    const conversation = await this.prisma.coachConversation.findFirst({
      where: { id, userId },
      select: {
        id: true,
        title: true,
        updatedAt: true,
        messages: {
          // Tool results are the only user rows without text (typed messages are never empty, and
          // persistStep stores tool results with text ""): skip them here instead of loading the
          // transcript JSON to find them.
          where: { NOT: { role: "user", text: "" } },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: {
            id: true,
            role: true,
            text: true,
            actions: true,
            cards: true,
            suggestions: true,
            feedback: true,
            createdAt: true,
          },
        },
      },
    });
    if (!conversation) throw notFound("Conversation");
    const messages = toViews(conversation.messages);
    // Meal cards show the meal as it is now (logged since, or deleted), not as it was drafted.
    const mealIds = messages.flatMap((m) =>
      m.cards.flatMap((c) => (c.kind === "meal_draft" ? [c.mealId] : [])),
    );
    const states = await this.meals.cardStates(userId, mealIds);
    for (const m of messages) m.cards = m.cards.map((c) => withMealState(c, states));
    return {
      id: conversation.id,
      title: conversation.title,
      updatedAt: conversation.updatedAt.toISOString(),
      messages,
    };
  }

  /** Rate one of the coach's replies (the id of the reply as listed by `get`). 404 if not theirs. */
  async rate(userId: string, messageId: string, rating: CoachFeedbackRating | null) {
    const { count } = await this.prisma.coachMessage.updateMany({
      where: { id: messageId, role: "assistant", conversation: { userId } },
      data: { feedback: rating },
    });
    if (!count) throw notFound("Message");
  }

  async remove(userId: string, id: string) {
    const { count } = await this.prisma.coachConversation.deleteMany({ where: { id, userId } });
    if (!count) throw notFound("Conversation");
  }

  /**
   * Writes one agent step atomically (assistant turn + its tool results). Returns the assistant
   * message id and the follow-ups its text offered. The display text drops the <follow_ups> block;
   * the transcript (`content`) keeps it, so the model sees what it offered.
   */
  private async persistStep(
    conversationId: string,
    step: AgentStep,
  ): Promise<{ id: string; suggestions: string[] }> {
    const usage = step.response.usage;
    const { text, suggestions } = splitFollowUps(step.text);
    const rows = await this.prisma.$transaction(
      step.messages.map((m, i) =>
        this.prisma.coachMessage.create({
          data: {
            conversationId,
            role: m.role,
            content: m.content as Prisma.InputJsonValue,
            text: i === 0 ? text : "",
            actions: i === 0 ? step.actions : [],
            ...(i === 0 && step.cards.length
              ? { cards: step.cards as unknown as Prisma.InputJsonValue }
              : {}),
            ...(i === 0 ? { suggestions } : {}),
            // createdAt ties are broken by insertion order via the id sort in reads.
            ...(i === 0
              ? {
                  tokensIn: usage.input_tokens + (usage.cache_creation_input_tokens ?? 0),
                  tokensOut: usage.output_tokens,
                  cacheReadTokens: usage.cache_read_input_tokens ?? 0,
                }
              : {}),
          },
          select: { id: true },
        }),
      ),
    );
    return { id: rows[0]!.id, suggestions };
  }

  private async recordCall(
    userId: string,
    call: { response?: BetaMessage; latencyMs: number; error?: unknown },
  ) {
    const u = call.response?.usage;
    await this.prisma.aiCall
      .create({
        data: {
          userId,
          type: "COACH_CHAT",
          provider: this.gateway.provider,
          model: call.response?.model ?? this.gateway.model,
          tokensIn: u
            ? u.input_tokens +
              (u.cache_read_input_tokens ?? 0) +
              (u.cache_creation_input_tokens ?? 0)
            : null,
          tokensOut: u?.output_tokens ?? null,
          latencyMs: call.latencyMs,
          success: !call.error,
          error: call.error
            ? String(call.error instanceof Error ? call.error.message : call.error).slice(0, 500)
            : null,
        },
      })
      .catch((err: Error) => this.logger.warn(`AiCall not recorded: ${err.message}`));
  }
}

function titleFrom(message: string): string {
  const oneLine = message.replace(/\s+/g, " ").trim();
  return oneLine.length > 60 ? `${oneLine.slice(0, 57)}…` : oneLine;
}

/**
 * Collapse the transcript (tool-result rows already left out) into chat bubbles: user text, and
 * one bubble per assistant reply.
 */
function toViews(
  rows: {
    id: string;
    role: string;
    text: string;
    actions: string[];
    cards: Prisma.JsonValue;
    suggestions: string[];
    feedback: string | null;
    createdAt: Date;
  }[],
): CoachMessageView[] {
  const views: CoachMessageView[] = [];
  for (const row of rows) {
    const prev = views.at(-1);
    const cards = Array.isArray(row.cards) ? (row.cards as unknown as CoachCard[]) : [];
    if (row.role === "assistant" && prev?.role === "assistant") {
      // Steps of the same reply (tool calls, then the answer) render as one bubble.
      prev.text = [prev.text, row.text].filter(Boolean).join("\n\n");
      prev.actions.push(...row.actions);
      prev.cards.push(...cards);
      if (row.suggestions.length) prev.suggestions = [...row.suggestions];
      continue;
    }
    views.push({
      id: row.id,
      role: row.role === "assistant" ? "assistant" : "user",
      text: row.text,
      actions: [...row.actions],
      cards,
      suggestions: [...row.suggestions],
      feedback: row.feedback === "up" || row.feedback === "down" ? row.feedback : null,
      createdAt: row.createdAt.toISOString(),
    });
  }
  // Follow-ups only make sense after the latest reply.
  const last = views.at(-1);
  for (const v of views) if (v !== last || v.role !== "assistant") v.suggestions = [];
  return views;
}

/** A stored meal card updated to the meal's current state; a deleted meal reads as DELETED. */
function withMealState(card: CoachCard, states: Map<string, CoachMealState>): CoachCard {
  if (card.kind !== "meal_draft") return card;
  const state = states.get(card.mealId);
  if (!state) return { ...card, status: "DELETED" };
  return {
    ...card,
    status: state.status,
    kcal: state.kcal ?? card.kcal,
    items: state.items.length ? state.items : card.items,
  };
}
