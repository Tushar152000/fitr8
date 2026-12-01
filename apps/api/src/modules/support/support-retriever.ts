import { createHash } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { SUPPORT_ANSWERER, type SupportAnswerer } from "../ai/index.js";
import { SupportFaqService, type FaqEntry } from "./support-faq.service.js";

/** How many FAQ entries the model sees for one question. */
export const TOP_K = 5;
/** Below this cosine similarity an entry is not about the question (meaning search). */
export const MIN_SIMILARITY = 0.35;
/** Reciprocal-rank-fusion constant: how much the lower ranks still count. */
const RRF_K = 60;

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

/** Merges ranked lists (reciprocal rank fusion): entries high in either list come first. */
export function fuse(lists: FaqEntry[][], limit = TOP_K): FaqEntry[] {
  const score = new Map<string, { entry: FaqEntry; s: number }>();
  for (const list of lists)
    list.forEach((entry, rank) => {
      const cur = score.get(entry.slug) ?? { entry, s: 0 };
      cur.s += 1 / (RRF_K + rank);
      score.set(entry.slug, cur);
    });
  return [...score.values()]
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.entry);
}

/**
 * Retrieval for the website help bot (RAG, 2026-12-01, user: answer from the frequently asked
 * questions only). Hybrid: the keyword search (`SupportFaqService.search`, typo-tolerant full text)
 * and, when the answerer can embed, a meaning search over the FAQ vectors (catches rewording and
 * Hindi/Hinglish), merged by reciprocal rank fusion. The FAQ vectors are built once per FAQ version, in memory (≈100
 * entries; no vector database needed). If embedding fails, keywords alone are used.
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
   * `previous` (the visitor's last question) is added only when the message alone finds nothing,
   * so "and on Android?" keeps its topic but a new question doesn't inherit the old one.
   */
  async retrieve(message: string, previous?: string): Promise<FaqEntry[]> {
    let found = await this.hybrid(message);
    if (!found.length && previous) found = await this.hybrid(`${message} ${previous}`);
    return found;
  }

  private async hybrid(text: string): Promise<FaqEntry[]> {
    const [keyword, meaning] = await Promise.all([
      this.faqs.search(text, TOP_K),
      this.meaning(text),
    ]);
    return fuse([keyword, meaning]);
  }

  /** Meaning search: the entries whose vectors are closest to the question's. */
  private async meaning(text: string): Promise<FaqEntry[]> {
    const embed = this.answerer.embed?.bind(this.answerer);
    if (!embed) return [];
    try {
      const faqs = await this.faqs.all();
      const [vectors, [query]] = await Promise.all([this.vectors(faqs, embed), embed([text])]);
      if (!query) return [];
      return faqs
        .map((entry, i) => ({ entry, sim: cosine(query, vectors[i] ?? []) }))
        .filter((x) => x.sim >= MIN_SIMILARITY)
        .sort((a, b) => b.sim - a.sim)
        .slice(0, TOP_K)
        .map((x) => x.entry);
    } catch (err) {
      this.logger.warn({ err }, "support meaning search failed; keywords only");
      return [];
    }
  }

  /** One vector per FAQ entry, rebuilt when the FAQ changes (after a seed). */
  private vectors(faqs: FaqEntry[], embed: (t: string[]) => Promise<number[][]>) {
    const key = createHash("sha256")
      .update(JSON.stringify(faqs.map((f) => [f.slug, f.question, f.answer])))
      .digest("hex");
    if (this.index?.key !== key) {
      const vectors = embed(faqs.map((f) => `${f.question}\n${f.answer}`));
      // A failed build is retried on the next question.
      vectors.catch(() => {
        if (this.index?.key === key) this.index = null;
      });
      this.index = { key, vectors };
    }
    return this.index.vectors;
  }
}
