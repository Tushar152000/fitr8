import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { buildIndex, searchIndex, type KeywordIndex } from "./support-search.js";

export { normaliseQuestion } from "./support-search.js";

export interface FaqEntry {
  slug: string;
  question: string;
  answer: string;
  /** The entry's `Keywords:` line (words people type that the question doesn't contain). */
  keywords?: string;
}

/** How long the FAQ stays cached; a reseed is picked up within this. */
const CACHE_MS = 5 * 60_000;

/**
 * The website support bot's FAQ (table `support_faqs`, loaded by the seed from
 * packages/db/prisma/data/support). The whole FAQ (about a hundred rows) is cached in memory with a
 * keyword index over it (`support-search.ts`: BM25, synonyms, Hinglish, typos).
 */
@Injectable()
export class SupportFaqService {
  private cache: { faqs: FaqEntry[]; index: KeywordIndex; at: number } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  private async snapshot() {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache;
    const faqs = await this.prisma.supportFaq.findMany({
      select: { slug: true, question: true, keywords: true, answer: true },
      orderBy: { slug: "asc" },
    });
    this.cache = { faqs, index: buildIndex(faqs), at: Date.now() };
    return this.cache;
  }

  /** Every FAQ entry in a fixed order. */
  async all(): Promise<FaqEntry[]> {
    return (await this.snapshot()).faqs;
  }

  /**
   * Keyword search, best first: an FAQ question asked word for word (the chips do this) always
   * first. `context` is the visitor's previous question, which joins at a lower weight
   * (`contextWeight`) so follow-ups keep their topic.
   */
  async search(
    text: string,
    limit = 6,
    opts: { context?: string; contextWeight?: number } = {},
  ): Promise<FaqEntry[]> {
    const { index } = await this.snapshot();
    return searchIndex(index, text, { limit, ...opts }).map((h) => h.doc);
  }
}
