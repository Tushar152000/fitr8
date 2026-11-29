import type { GoogleGenAI } from "@google/genai";
import { describe, expect, it } from "vitest";
import { GeminiExtractor } from "./gemini.extractor.js";
import type { MealContext } from "./types.js";

const context: MealContext = { mealType: "LUNCH", dietType: "VEG" };

type Reply = {
  text?: string;
  finishReason?: string;
  blockReason?: string;
};

function fakeGemini({ text = "", finishReason = "STOP", blockReason }: Reply) {
  const requests: Record<string, unknown>[] = [];
  const client = {
    models: {
      async generateContent(params: Record<string, unknown>) {
        requests.push(params);
        return {
          text,
          modelVersion: "gemini-test-001",
          candidates: [{ finishReason }],
          promptFeedback: blockReason ? { blockReason } : undefined,
          usageMetadata: {
            promptTokenCount: 1300,
            candidatesTokenCount: 200,
            thoughtsTokenCount: 100,
          },
        };
      },
    },
  } as unknown as GoogleGenAI;
  return { extractor: new GeminiExtractor(client, "gemini-test"), requests };
}

describe("GeminiExtractor", () => {
  it("sends a high-resolution image with a JSON schema and validates the reply", async () => {
    const analysis = { isFood: true, items: [], hiddenFatLikely: false };
    const { extractor, requests } = fakeGemini({ text: JSON.stringify(analysis) });
    const result = await extractor.analyzeMealPhoto({
      image: { data: Buffer.from("img"), mediaType: "image/jpeg" },
      context,
    });

    expect(result.data).toMatchObject(analysis);
    // Thinking tokens are billed as output, so they count in tokensOut.
    expect(result.usage).toMatchObject({
      provider: "gemini",
      model: "gemini-test-001",
      tokensIn: 1300,
      tokensOut: 300,
    });
    const request = requests[0] as {
      model: string;
      contents: { parts: Record<string, unknown>[] }[];
      config: Record<string, unknown>;
    };
    expect(request.model).toBe("gemini-test");
    expect(request.contents[0]!.parts[0]).toEqual({
      inlineData: { data: Buffer.from("img").toString("base64"), mimeType: "image/jpeg" },
      mediaResolution: { level: "MEDIA_RESOLUTION_HIGH" },
    });
    expect(request.config).toMatchObject({
      responseMimeType: "application/json",
      thinkingConfig: { thinkingLevel: "LOW" },
    });
    expect(request.config.responseJsonSchema).toMatchObject({ type: "object" });
    expect(request.config.systemInstruction).toContain("Estimating portions");
  });

  it("rejects replies that don't match the schema", async () => {
    const { extractor } = fakeGemini({ text: '{"nope":true}' });
    await expect(extractor.parseMealText({ text: "2 roti", context })).rejects.toThrow(
      "Model did not return structured output",
    );
  });

  it("reports cut-off output", async () => {
    const { extractor } = fakeGemini({ finishReason: "MAX_TOKENS" });
    await expect(extractor.parseMealText({ text: "2 roti", context })).rejects.toThrow(
      "Model output was cut off",
    );
  });

  it("reports a blocked or safety-stopped request", async () => {
    const blocked = fakeGemini({ blockReason: "SAFETY" });
    await expect(blocked.extractor.parseMealText({ text: "2 roti", context })).rejects.toThrow(
      "declined",
    );
    const stopped = fakeGemini({ finishReason: "SAFETY" });
    await expect(stopped.extractor.parseMealText({ text: "2 roti", context })).rejects.toThrow(
      "declined",
    );
  });
});
