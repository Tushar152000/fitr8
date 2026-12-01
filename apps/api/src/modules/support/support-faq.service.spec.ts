import { describe, expect, it, vi } from "vitest";
import type { PrismaService } from "../../infra/prisma/prisma.service.js";
import { SupportFaqService, normaliseQuestion } from "./support-faq.service.js";

const ROWS = [
  {
    slug: "free",
    question: "Is FITR8 free?",
    keywords: "cost, price",
    answer: "Yes, you can start free.",
  },
  {
    slug: "cancel",
    question: "How do I cancel?",
    keywords: "refund",
    answer: "In the store settings.",
  },
];

describe("SupportFaqService", () => {
  it("loads the FAQ once into memory and searches it there", async () => {
    const findMany = vi.fn(async () => ROWS);
    const faqs = new SupportFaqService({ supportFaq: { findMany } } as unknown as PrismaService);
    expect((await faqs.search("can I get a refund?")).map((f) => f.slug)).toEqual(["cancel"]);
    expect((await faqs.search("Is FITR8 free?"))[0]!.slug).toBe("free");
    expect(await faqs.all()).toHaveLength(2);
    expect(findMany).toHaveBeenCalledTimes(1);
  });
});

describe("normaliseQuestion", () => {
  it("ignores case, punctuation and spacing so a chip's question matches exactly", () => {
    expect(normaliseQuestion("  How much is Premium? ")).toBe(
      normaliseQuestion("how much is premium"),
    );
    expect(normaliseQuestion("Is FITR8 free?")).not.toBe(normaliseQuestion("Is it free?"));
  });
});
