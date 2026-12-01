import { createHash } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { SUPPORT_ANSWERER, type SupportAnswerer } from "../ai/index.js";
import { SupportFaqService, type FaqEntry } from "./support-faq.service.js";

/** How many FAQ entries the model sees for one question (it may combine several). */
export const TOP_K = 6;
/**
 * Below this cosine similarity an entry is not about the question (meaning search). Kept low on
 * purpose: the model reads the entries and says NO_ANSWER when none fits, so a loose candidate costs
 * a few tokens while a missed one costs the answer (cross-language questions score low).
 */
export const MIN_SIMILARITY = 0.25;
/** Reciprocal-rank-fusion constant: how much the lower ranks still count. */
const RRF_K = 60;

/**
 * Words that mark a message as leaning on the one before ("and on Android?", "is that free?",
 * "uska price?"): the previous question then counts almost as much as the new one.
 */
const FOLLOW_UP =
  /^(and|also|but|so|or|then|aur|what about|how about|same for)\b|\b(that|this|those|these|them|they|it'?s|its|iska|uska|isme|usme|iske|uske|wo|woh)\b/i;

/** How much the previous question counts in the search: a follow-up vs a new question. */
export const CONTEXT_WEIGHT = { followUp: 0.8, newQuestion: 0.3 } as const;

export const isFollowUp = (message: string) =>
  FOLLOW_UP.test(message) || message.trim().split(/\s+/).length <= 4;

export const cosine = (a: number[], b: number[]) => {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
};

/**
 * Merges ranked lists (reciprocal rank fusion): entries high in any list come first. A list can be
 * given a weight (`{ list, weight }`), so the search on the new message counts more than the one
 * with the previous question added.
 */
export function fuse(
  lists: (FaqEntry[] | { list: FaqEntry[]; weight: number })[],
  limit = TOP_K,
): FaqEntry[] {
  const score = new Map<string, { entry: FaqEntry; s: number }>();
  for (const item of lists) {
    const { list, weight } = Array.isArray(item) ? { list: item, weight: 1 } : item;
    list.forEach((entry, rank) => {
      const cur = score.get(entry.slug) ?? { entry, s: 0 };
      cur.s += weight / (RRF_K + rank);
      score.set(entry.slug, cur);
    });
  }
  return [...score.values()]
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.entry);
}

/** The text an entry is embedded as: its question, the words people use for it, and the answer. */
export const embedText = (f: FaqEntry) =>
  [f.question, f.keywords ? `Also asked as: ${f.keywords}` : "", f.answer]
    .filter(Boolean)
    .join("\n");

/**
 * Retrieval for the website help bot (RAG, docs/CHATBOT.md §2). Hybrid:
 *  - keyword search (`SupportFaqService.search`: BM25 with synonyms, Hinglish and typos), with the
 *    visitor's previous question added at a lower weight;
 *  - when the answerer can embed, meaning search over the FAQ vectors (catches rewording, Hindi and
 *    Hinglish) for the message, and for the message with the previous question (follow-ups);
 * merged by weighted reciprocal rank fusion. The FAQ vectors are built once per FAQ version, in memory
 * (≈100 entries; no vector database needed). If embedding fails, keywords alone are used.
 */
@Injectable()
export class SupportRetriever {
  private readonly logger = new Logger(SupportRetriever.name);
  private index: { key: string; vectors: Promise<number[][]> } | null = null;

  constructor(
    private readonly faqs: SupportFaqService,
    @Inject(SUPPORT_ANSWERER) private readonly answerer: SupportAnswerer,
  ) {}

  /**
   * The FAQ entries for `message`, best first, at most TOP_K; empty when nothing fits.
   * `previous` (the visitor's last question) always takes part, weighted by whether the message
   * looks like a follow-up, so "is that free?" keeps its topic but a new question wins on its own words.
   */
  async retrieve(message: string, previous?: string): Promise<FaqEntry[]> {
    const followUp = !!previous && isFollowUp(message);
    const contextWeight = followUp ? CONTEXT_WEIGHT.followUp : CONTEXT_WEIGHT.newQuestion;
    const [keyword, meaning] = await Promise.all([
      this.faqs.search(message, TOP_K, previous ? { context: previous, contextWeight } : {}),
      this.meaning(previous ? [message, `${previous}\n${message}`] : [message]),
    ]);
    const [own = [], withPrevious = []] = meaning;
    return fuse([
      { list: keyword, weight: 1 },
      { list: own, weight: followUp ? 0.6 : 1 },
      { list: withPrevious, weight: followUp ? 1 : 0.4 },
    ]);
  }

  /** Meaning search: for each text, the entries whose vectors are closest to it. */
  private async meaning(texts: string[]): Promise<FaqEntry[][]> {
    const embed = this.answerer.embed?.bind(this.answerer);
    if (!embed) return [];
    try {
      const faqs = await this.faqs.all();
      const [vectors, queries] = await Promise.all([this.vectors(faqs, embed), embed(texts)]);
      return queries.map((query) =>
        faqs
          .map((entry, i) => ({ entry, sim: cosine(query, vectors[i] ?? []) }))
          .filter((x) => x.sim >= MIN_SIMILARITY)
          .sort((a, b) => b.sim - a.sim)
          .slice(0, TOP_K)
          .map((x) => x.entry),
      );
    } catch (err) {
      this.logger.warn({ err }, "support meaning search failed; keywords only");
      return [];
    }
  }

  /** One vector per FAQ entry, rebuilt when the FAQ changes (after a seed). */
  private vectors(faqs: FaqEntry[], embed: (t: string[]) => Promise<number[][]>) {
    const key = createHash("sha256")
      .update(JSON.stringify(faqs.map(embedText)))
      .digest("hex");
    if (this.index?.key !== key) {
      const vectors = embed(faqs.map(embedText));
      // A failed build is retried on the next question.
      vectors.catch(() => {
        if (this.index?.key === key) this.index = null;
      });
      this.index = { key, vectors };
    }
    return this.index.vectors;
  }
}
