import { Injectable, Logger } from "@nestjs/common";
import type { SupportQuestionStatus } from "@fitr8/contracts";
import { supportCan } from "@fitr8/domain/support";
import { AppError, notFound } from "../../common/errors.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import type { StaffActor } from "../admin/staff.service.js";
import { sanitizeQuestion } from "./question-log.js";

export const SUPPORT_QUESTIONS_PAGE_SIZE = 50;

/**
 * The questions the help bot couldn't answer, collected for the team (/admin/support). The chat only
 * ever calls `record`, which never throws: losing a log line must not break a visitor's answer.
 * Owns `support_questions`.
 */
@Injectable()
export class SupportQuestionsService {
  private readonly logger = new Logger(SupportQuestionsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Counts one more ask of this (sanitised) question; a question already marked answered reopens. */
  async record(raw: string, now = new Date()): Promise<void> {
    const clean = sanitizeQuestion(raw);
    if (!clean) return;
    try {
      await this.prisma.supportQuestion.upsert({
        where: { key: clean.key },
        create: {
          question: clean.question,
          key: clean.key,
          firstAskedAt: now,
          lastAskedAt: now,
        },
        update: { count: { increment: 1 }, lastAskedAt: now },
      });
      // The FAQ was supposed to cover it, yet visitors still get no answer: back to the team's list.
      await this.prisma.supportQuestion.updateMany({
        where: { key: clean.key, status: "ANSWERED" },
        data: { status: "OPEN" },
      });
    } catch (err) {
      this.logger.error({ err }, "could not record an unanswered support question");
    }
  }

  /** Most asked first, a page at a time, within one status. */
  async list(actor: StaffActor, status: SupportQuestionStatus, page: number) {
    this.requireCan(actor, "read");
    const [total, open, rows] = await Promise.all([
      this.prisma.supportQuestion.count({ where: { status } }),
      this.prisma.supportQuestion.count({ where: { status: "OPEN" } }),
      this.prisma.supportQuestion.findMany({
        where: { status },
        orderBy: [{ count: "desc" }, { lastAskedAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * SUPPORT_QUESTIONS_PAGE_SIZE,
        take: SUPPORT_QUESTIONS_PAGE_SIZE,
      }),
    ]);
    return {
      items: rows.map((r) => ({
        id: r.id,
        question: r.question,
        count: r.count,
        status: r.status,
        firstAskedAt: r.firstAskedAt,
        lastAskedAt: r.lastAskedAt,
      })),
      page,
      pages: Math.max(1, Math.ceil(total / SUPPORT_QUESTIONS_PAGE_SIZE)),
      total,
      open,
    };
  }

  async setStatus(actor: StaffActor, id: string, status: SupportQuestionStatus) {
    this.requireCan(actor, "manage");
    const found = await this.prisma.supportQuestion.findUnique({ where: { id } });
    if (!found) throw notFound("Question");
    const row = await this.prisma.supportQuestion.update({ where: { id }, data: { status } });
    return {
      id: row.id,
      question: row.question,
      count: row.count,
      status: row.status,
      firstAskedAt: row.firstAskedAt,
      lastAskedAt: row.lastAskedAt,
    };
  }

  private requireCan(actor: StaffActor, action: "read" | "manage") {
    if (!supportCan(actor.role, action))
      throw new AppError(403, "Your role on the team can't do that");
  }
}
