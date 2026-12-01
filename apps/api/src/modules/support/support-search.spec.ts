import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildIndex, queryTerms, searchIndex, stem, type SearchDoc } from "./support-search.js";

const doc = (slug: string, question: string, answer: string, keywords = ""): SearchDoc => ({
  slug,
  question,
  answer,
  keywords,
});

const FIXTURE = [
  doc("free", "Is FITR8 free?", "Yes, you can start free. Free includes typed meals.", "cost, pay"),
  doc("price", "How much is Premium?", "₹189 a month or ₹1,999 a year.", "price, cost"),
  doc("coach-free", "Is the AI coach free?", "No, the coach is part of Premium."),
  doc("coach", "What is the AI coach?", "A chat inside the app. It's a Premium feature."),
  doc("devices", "Does FITR8 work on both iPhone and Android?", "Yes, there is an app for both."),
  doc("cancel", "How do I cancel?", "Cancel in your store settings.", "refund, unsubscribe"),
  doc("log-workout", "Can I log my own workout?", "Yes, log sessions from your plan."),
];
const index = buildIndex(FIXTURE);
const top = (text: string, context?: string) =>
  searchIndex(index, text, { context, contextWeight: 0.8 }).map((h) => h.doc.slug);

describe("support keyword search", () => {
  it("stems both sides the same way", () => {
    expect(stem("logged")).toBe("log");
    expect(stem("logging")).toBe("log");
    expect(stem("workouts")).toBe("workout");
    expect(stem("cancelled")).toBe("cancel");
    expect(stem("entries")).toBe("entry");
    expect(stem("access")).toBe("access");
  });

  it("adds synonyms and Hinglish at a lower weight and corrects typos", () => {
    const terms = queryTerms(index, "kitne paise for pro on adnroid");
    expect(terms.get("android")).toBe(1);
    expect(terms.get("premium")).toBeLessThan(1);
    expect(terms.get("price")).toBeLessThan(1);
    // Function words carry no weight.
    expect(terms.has("for")).toBe(false);
  });

  it("puts an FAQ question asked word for word first", () => {
    expect(top("is the ai coach free")[0]).toBe("coach-free");
  });

  it("ranks the rare, telling word above the common one", () => {
    expect(top("is coach free?")[0]).toBe("coach-free");
    expect(top("how do I record a workout")[0]).toBe("log-workout");
    expect(top("ios app")[0]).toBe("devices");
    expect(top("can i get a refund")[0]).toBe("cancel");
  });

  it("keeps a follow-up on the previous question's topic", () => {
    expect(top("is that free?", "what is the AI coach")[0]).toBe("coach-free");
    expect(top("what about android?", "is there an iphone app")[0]).toBe("devices");
    // A new question still wins on its own words.
    expect(top("how do i cancel", "what is the AI coach")[0]).toBe("cancel");
  });

  it("finds nothing for a question that only shares a filler or a stray word", () => {
    expect(top("flurbo zibble")).toEqual([]);
    expect(top("can you?")).toEqual([]);
    expect(top("can i pay with bitcoin crypto tokens")).toEqual([]);
  });
});

/**
 * Retrieval over the real FAQ (packages/db/prisma/data/support): realistic visitor questions must
 * find the right entry in the top 3. Fails when an FAQ edit or a search change breaks a common
 * question; fix the entry's Keywords line or the search, not the expectation.
 */
describe("support keyword search over the real FAQ", () => {
  const dir = new URL("../../../../../packages/db/prisma/data/support/", import.meta.url);
  const entries = readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .flatMap((f) =>
      readFileSync(new URL(f, dir), "utf8")
        .split(/^## /m)
        .slice(1)
        .map((block) => {
          const [question = "", ...rest] = block.split("\n");
          const body = rest.join("\n").trim();
          const keywords = body.match(/^Keywords:\s*(.+)$/m)?.[1] ?? "";
          const answer = body.replace(/^Keywords:.*$/m, "").trim();
          return doc(question.trim(), question.trim(), answer, keywords);
        }),
    );
  const real = buildIndex(entries);
  const find = (text: string, context?: string) =>
    searchIndex(real, text, { context, contextWeight: 0.8 })
      .slice(0, 3)
      .map((h) => h.doc.question);

  it.each([
    ["how much does it cost", "How much is Premium?"],
    ["premium kitne ka hai", "How much is Premium?"],
    ["paise kitne lagte hai", "How much is Premium?"],
    ["is there a free trial", "Is there a free trial?"],
    ["what happens after the trial ends", "Is there a free trial?"],
    ["kya ye free hai", "Is FITR8 free?"],
    ["free vs premium", "What's the difference between Free and Premium?"],
    ["is the coach free", "Is the AI coach free?"],
    ["is it on adnroid", "Does FITR8 work on both iPhone and Android?"],
    ["ios app?", "Does FITR8 work on both iPhone and Android?"],
    ["can I use it on my laptop", "Is there a website version?"],
    ["how do I log a workout", "Can I log my own workout without Premium?"],
    ["how do i add food", "How do I log a meal?"],
    ["how do I set a reminder", "How do I set a reminder?"],
    ["notifications not coming", "Why am I not getting reminders?"],
    ["can i get a refund", "How do I cancel?"],
    ["account kaise delete kare", "How do I delete my account?"],
    ["is my data safe", "Is my data private and safe?"],
    ["google fit support?", "Can FITR8 connect to Apple Health or Health Connect?"],
    ["does it work for vegetarians", "Does FITR8 work for vegetarians?"],
    ["give me a program", "Does FITR8 plan my workouts?"],
    ["can I pay with UPI", "How can I pay for Premium?"],
    ["whatsapp number?", "How do I contact FITR8?"],
  ])("%s → %s", (question, expected) => {
    expect(find(question)).toContain(expected);
  });

  it("follow-ups keep their topic", () => {
    expect(find("is that free?", "what is the ai coach")[0]).toBe("Is the AI coach free?");
    expect(find("and how do I cancel?", "how much is premium")[0]).toBe("How do I cancel?");
  });
});
