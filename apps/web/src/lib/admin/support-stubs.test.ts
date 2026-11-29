import { describe, expect, it } from "vitest";
import { faqStubs } from "./support-stubs";

describe("faqStubs", () => {
  it("makes one `## Question` entry per question, with a line for the answer", () => {
    expect(
      faqStubs([
        { question: "Does it work with Fitbit?" },
        { question: "Is there a family plan?" },
      ]),
    ).toBe(
      "## Does it work with Fitbit?\nWrite the answer here.\n\n## Is there a family plan?\nWrite the answer here.\n",
    );
  });

  it("is empty for no questions", () => {
    expect(faqStubs([])).toBe("");
  });
});
