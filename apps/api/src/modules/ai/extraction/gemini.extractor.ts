import {
  FinishReason,
  PartMediaResolutionLevel,
  ThinkingLevel,
  type GoogleGenAI,
  type Part,
} from "@google/genai";
import { LabelReadSchema, MealAnalysisSchema, ReminderDraftSchema } from "@fitr8/contracts";
import { z, type ZodType } from "zod";
import {
  LABEL_SYSTEM_PROMPT,
  REMINDER_SYSTEM_PROMPT,
  SYSTEM_PROMPT,
  photoUserPrompt,
  reminderUserPrompt,
  textUserPrompt,
} from "./prompts.js";
import type { AiResult, FoodExtractor, ImageInput, MealContext, ReminderRequest } from "./types.js";

/**
 * Gemini generateContent with a JSON schema response. Images are sent at high media resolution
 * (Google's recommendation for image analysis, ~1120 tokens) so small items and portion edges
 * stay visible; thinking runs at LOW to keep a scan fast. The reply is validated with Zod.
 */
export class GeminiExtractor implements FoodExtractor {
  readonly name = "gemini";

  constructor(
    private readonly client: GoogleGenAI,
    private readonly model: string,
  ) {}

  analyzeMealPhoto({ image, context }: { image: ImageInput; context: MealContext }) {
    return this.extract(MealAnalysisSchema, SYSTEM_PROMPT, [
      imagePart(image),
      { text: photoUserPrompt(context) },
    ]);
  }

  parseMealText({ text, context }: { text: string; context: MealContext }) {
    return this.extract(MealAnalysisSchema, SYSTEM_PROMPT, [
      { text: textUserPrompt(text, context) },
    ]);
  }

  readNutritionLabel({ image }: { image: ImageInput }) {
    return this.extract(LabelReadSchema, LABEL_SYSTEM_PROMPT, [
      imagePart(image),
      { text: "Read this nutrition label." },
    ]);
  }

  parseReminder({ text, localNow }: ReminderRequest) {
    return this.extract(ReminderDraftSchema, REMINDER_SYSTEM_PROMPT, [
      { text: reminderUserPrompt(text, localNow) },
    ]);
  }

  private async extract<T>(
    schema: ZodType<T>,
    systemInstruction: string,
    parts: Part[],
  ): Promise<AiResult<T>> {
    const started = Date.now();
    const { $schema: _ignored, ...jsonSchema } = z.toJSONSchema(schema, {
      io: "output",
    }) as Record<string, unknown>;
    const res = await this.client.models.generateContent({
      model: this.model,
      contents: [{ role: "user", parts }],
      config: {
        systemInstruction,
        maxOutputTokens: 16_000,
        responseMimeType: "application/json",
        responseJsonSchema: jsonSchema,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    if (res.promptFeedback?.blockReason) throw new Error("The model declined to read this image");
    const finish = res.candidates?.[0]?.finishReason;
    if (finish === FinishReason.MAX_TOKENS) throw new Error("Model output was cut off");
    if (finish && finish !== FinishReason.STOP)
      throw new Error("The model declined to read this image");
    const parsed = schema.safeParse(parseJson(res.text));
    if (!parsed.success) throw new Error("Model did not return structured output");

    const usage = res.usageMetadata;
    return {
      data: parsed.data,
      usage: {
        provider: this.name,
        model: res.modelVersion ?? this.model,
        tokensIn: usage?.promptTokenCount,
        // Thinking tokens are billed as output.
        tokensOut:
          usage?.candidatesTokenCount === undefined
            ? undefined
            : usage.candidatesTokenCount + (usage.thoughtsTokenCount ?? 0),
        latencyMs: Date.now() - started,
      },
    };
  }
}

function imagePart(image: ImageInput): Part {
  return {
    inlineData: { data: image.data.toString("base64"), mimeType: image.mediaType },
    mediaResolution: { level: PartMediaResolutionLevel.MEDIA_RESOLUTION_HIGH },
  };
}

function parseJson(text: string | undefined): unknown {
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
