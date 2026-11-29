import type { MealAnalysis } from "@fitr8/contracts";
import { describe, expect, it, vi } from "vitest";
import { RoutedExtractor } from "./routed.extractor.js";
import type { AiResult, FoodExtractor, MealContext } from "./types.js";

const context: MealContext = { mealType: "LUNCH", dietType: "VEG" };
const image = { data: Buffer.from("img"), mediaType: "image/jpeg" };

function result(model: string): AiResult<MealAnalysis> {
  return {
    data: { isFood: true, items: [], hiddenFatLikely: false },
    usage: { provider: "x", model, latencyMs: 1 },
  };
}

const fail = async (): Promise<AiResult<MealAnalysis>> => {
  throw new Error("503 overloaded");
};

function fake(
  name: string,
  model: string,
  behaviour?: () => Promise<AiResult<MealAnalysis>>,
): FoodExtractor {
  const answer = behaviour ?? (async () => result(model));
  return {
    name,
    analyzeMealPhoto: vi.fn(answer),
    parseMealText: vi.fn(answer),
    readNutritionLabel: vi.fn(async () => ({ label: model })),
    parseReminder: vi.fn(async () => ({ reminder: model })),
  } as unknown as FoodExtractor;
}

describe("RoutedExtractor", () => {
  it("sends photos and typed meals to their models, labels and reminders to the main one", async () => {
    const photo = fake("gemini", "flash");
    const text = fake("gemini", "flash-lite");
    const main = fake("anthropic", "opus");
    const routed = new RoutedExtractor({ photo, text }, main);

    expect((await routed.analyzeMealPhoto({ image, context })).usage.model).toBe("flash");
    expect((await routed.parseMealText({ text: "2 roti", context })).usage.model).toBe(
      "flash-lite",
    );
    expect(await routed.readNutritionLabel({ image })).toEqual({ label: "opus" });
    expect(await routed.parseReminder({ text: "water at 9", localNow: "now" })).toEqual({
      reminder: "opus",
    });
    expect(main.analyzeMealPhoto).not.toHaveBeenCalled();
    expect(main.parseMealText).not.toHaveBeenCalled();
    expect(routed.name).toBe("anthropic");
  });

  it("falls back to the main model when a dedicated model fails", async () => {
    const main = fake("anthropic", "opus");
    const routed = new RoutedExtractor(
      { photo: fake("gemini", "flash", fail), text: fake("gemini", "flash-lite", fail) },
      main,
    );

    expect((await routed.analyzeMealPhoto({ image, context })).usage.model).toBe("opus");
    expect((await routed.parseMealText({ text: "2 roti", context })).usage.model).toBe("opus");
    expect(main.analyzeMealPhoto).toHaveBeenCalledOnce();
    expect(main.parseMealText).toHaveBeenCalledOnce();
  });

  it("never falls back to the mock: the dedicated model's error surfaces", async () => {
    const main = fake("mock", "mock");
    const routed = new RoutedExtractor(
      { photo: fake("gemini", "flash", fail), text: fake("gemini", "flash-lite", fail) },
      main,
    );

    await expect(routed.analyzeMealPhoto({ image, context })).rejects.toThrow("503 overloaded");
    await expect(routed.parseMealText({ text: "2 roti", context })).rejects.toThrow(
      "503 overloaded",
    );
    expect(main.analyzeMealPhoto).not.toHaveBeenCalled();
    expect(main.parseMealText).not.toHaveBeenCalled();
  });
});
