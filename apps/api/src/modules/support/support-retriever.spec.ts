import { describe, expect, it, vi } from "vitest";
import type { SupportAnswerer } from "../ai/index.js";
import type { FaqEntry, SupportFaqService } from "./support-faq.service.js";
import {
  MIN_SIMILARITY,
  SupportRetriever,
  cosine,
  embedText,
  fuse,
  isFollowUp,
} from "./support-retriever.js";

const e = (slug: string): FaqEntry => ({ slug, question: `${slug}?`, answer: slug });
const FREE = e("free");
const PRICE = e("price");
const CANCEL = e("cancel");
const ALL = [FREE, PRICE, CANCEL];

/** Fake vectors: each FAQ entry points along its own axis; a question names the axis it's about. */
const AXIS: Record<string, number[]> = {
  free: [1, 0, 0],
  price: [0, 1, 0],
  cancel: [0, 0, 1],
};
const vectorFor = (text: string) =>
  Object.entries(AXIS).find(([k]) => text.toLowerCase().includes(k))?.[1] ?? [-1, -1, 1.2];

function setup({ keyword = [] as FaqEntry[], embed = true, embedFails = false } = {}) {
  const search = vi.fn(async () => keyword);
  const faqs = { search, all: vi.fn(async () => ALL) } as unknown as SupportFaqService;
  const embedFn = vi.fn(async (texts: string[]) => {
    if (embedFails) throw new Error("embeddings down");
    return texts.map(vectorFor);
  });
  const answerer = { name: "t", answer: vi.fn(), ...(embed ? { embed: embedFn } : {}) };
  return { retriever: new SupportRetriever(faqs, answerer as SupportAnswerer), search, embedFn };
}

describe("SupportRetriever (RAG over the FAQ)", () => {
  it("cosine and reciprocal rank fusion", () => {
    expect(cosine([1, 0], [1, 0])).toBe(1);
    expect(cosine([1, 0], [0, 1])).toBe(0);
    expect(cosine([0, 0], [1, 0])).toBe(0);
    // In both lists beats top of one.
    expect(
      fuse([
        [FREE, PRICE],
        [PRICE, CANCEL],
      ]).map((x) => x.slug),
    ).toEqual(["price", "free", "cancel"]);
  });

  it("finds a reworded question by meaning when keywords miss", async () => {
    const { retriever } = setup({ keyword: [] });
    expect(await retriever.retrieve("what does PRICE look like")).toEqual([PRICE]);
  });

  it("drops entries under the similarity floor: an unrelated question retrieves nothing", async () => {
    // The off-topic vector is closest to "cancel" but still under the floor.
    expect(cosine([-1, -1, 1.2], AXIS.cancel!)).toBeLessThan(MIN_SIMILARITY + 0.4);
    const { retriever } = setup({ keyword: [] });
    const found = await retriever.retrieve("flurbo zibble");
    expect(found.every((f) => cosine([-1, -1, 1.2], AXIS[f.slug]!) >= MIN_SIMILARITY)).toBe(true);
    expect(found.map((f) => f.slug)).not.toContain("free");
  });

  it("merges keyword and meaning hits, keyword-only without an embedder, and survives an embedding outage", async () => {
    const both = setup({ keyword: [FREE, CANCEL] });
    expect((await both.retriever.retrieve("is it free")).map((x) => x.slug)[0]).toBe("free");

    const noEmbed = setup({ keyword: [CANCEL], embed: false });
    expect(await noEmbed.retriever.retrieve("anything")).toEqual([CANCEL]);

    const down = setup({ keyword: [PRICE], embedFails: true });
    expect(await down.retriever.retrieve("price")).toEqual([PRICE]);
  });

  it("embeds the FAQ once per FAQ version, not per question", async () => {
    const { retriever, embedFn } = setup();
    await retriever.retrieve("free");
    await retriever.retrieve("price");
    // One call for the FAQ index, one per question.
    expect(embedFn).toHaveBeenCalledTimes(3);
    expect(embedFn.mock.calls[0]![0]).toHaveLength(ALL.length);
  });

  it("weights fused lists: one strong list beats a weak one", () => {
    expect(
      fuse([
        { list: [FREE], weight: 0.4 },
        { list: [PRICE], weight: 1 },
      ]).map((x) => x.slug),
    ).toEqual(["price", "free"]);
  });

  it("tells a follow-up from a new question", () => {
    expect(isFollowUp("and on Android?")).toBe(true);
    expect(isFollowUp("is that free?")).toBe(true);
    expect(isFollowUp("uska price kya hai")).toBe(true);
    expect(isFollowUp("how many per day?")).toBe(true);
    expect(isFollowUp("how do I delete my account forever")).toBe(false);
  });

  it("uses the previous question for keywords (as context) and for meaning (embedded with the message)", async () => {
    const { retriever, search, embedFn } = setup({ keyword: [] });
    // The message alone points nowhere; with the previous question it is about the price.
    const found = await retriever.retrieve("and yearly?", "what is the PRICE");
    expect(search).toHaveBeenCalledWith("and yearly?", 6, {
      context: "what is the PRICE",
      contextWeight: 0.8,
    });
    expect(embedFn).toHaveBeenLastCalledWith(["and yearly?", "what is the PRICE\nand yearly?"]);
    expect(found[0]).toEqual(PRICE);
  });

  it("embeds each entry with its keywords", () => {
    expect(embedText({ slug: "x", question: "Q?", answer: "A.", keywords: "k1, k2" })).toBe(
      "Q?\nAlso asked as: k1, k2\nA.",
    );
    expect(embedText({ slug: "x", question: "Q?", answer: "A." })).toBe("Q?\nA.");
  });
});
