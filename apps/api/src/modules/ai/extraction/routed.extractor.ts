import { Logger } from "@nestjs/common";
import type { FoodExtractor, ImageInput, MealContext, ReminderRequest } from "./types.js";

/**
 * Meal photos and typed meals go to dedicated fast models; labels and reminders stay on the main
 * provider. If a dedicated model fails (outage, timeout, bad output) the main provider answers, so
 * a scan or a typed meal still succeeds. A mock main provider is never used as a fallback: canned
 * results must not reach a real user.
 */
export class RoutedExtractor implements FoodExtractor {
  private readonly logger = new Logger(RoutedExtractor.name);

  constructor(
    private readonly routes: { photo: FoodExtractor; text: FoodExtractor },
    private readonly main: FoodExtractor,
  ) {}

  /** The main provider's name; each AiCall row records the provider that actually answered. */
  get name() {
    return this.main.name;
  }

  analyzeMealPhoto(input: { image: ImageInput; context: MealContext }) {
    return this.withFallback("meal photo", this.routes.photo, (e) => e.analyzeMealPhoto(input));
  }

  parseMealText(input: { text: string; context: MealContext }) {
    return this.withFallback("typed meal", this.routes.text, (e) => e.parseMealText(input));
  }

  readNutritionLabel(input: { image: ImageInput }) {
    return this.main.readNutritionLabel(input);
  }

  parseReminder(input: ReminderRequest) {
    return this.main.parseReminder(input);
  }

  private async withFallback<T>(
    what: string,
    preferred: FoodExtractor,
    call: (extractor: FoodExtractor) => Promise<T>,
  ): Promise<T> {
    try {
      return await call(preferred);
    } catch (error) {
      if (this.main.name === "mock") throw error;
      this.logger.warn(
        `${preferred.name} ${what} failed, using ${this.main.name}: ${(error as Error).message}`,
      );
      return call(this.main);
    }
  }
}
