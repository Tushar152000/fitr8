import type { SupportAnswerer, SupportFact } from "./types.js";

/** Dev, test and CI: answers with the best keyword match as written. No key needed. */
export class MockSupportAnswerer implements SupportAnswerer {
  readonly name = "mock";
  async answer({ retrieved }: { retrieved: SupportFact[] }) {
    const top = retrieved[0];
    return {
      data: { reply: top?.answer ?? "", followUps: [], noAnswer: !top },
      usage: { provider: this.name, model: "mock", latencyMs: 0 },
    };
  }
}
