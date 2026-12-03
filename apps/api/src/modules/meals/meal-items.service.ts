import { Injectable } from "@nestjs/common";
import type { DetectedItem } from "@fitr8/contracts";
import { scaleNutrition } from "@fitr8/domain/nutrition";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { visibleFoodTo } from "../foods/food-visibility.js";

const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Units with a standard weight; everything else (cup, glass, bowl, katori…) varies by vessel. */
const FIXED_UNITS = new Set(["piece", "sachet", "tsp", "tbsp", "cube", "scoop", "shot", "can"]);

/**
 * Foods the AI's item names may match: generic foods only. Never a label scan, even a "verified"
 * one: its name is whatever the user typed and "verified" only means the typed numbers add up, so
 * one person could otherwise name a 0 kcal label "dal makhani" and price everyone's dal at 0. No
 * branded barcode products either (those are reached by scanning or search, not by a name like
 * "biscuit").
 */
const AI_MATCHABLE = {
  barcode: null,
  source: { not: "LABEL_SCAN" as const },
};

interface Candidate {
  name: string;
  aliases: string[];
}

/** Word suffixes of a name, longest first: "plain white rice" → ["plain white rice", "white rice", "rice"]. */
function wordSuffixes(n: string): string[] {
  const words = n.split(" ");
  return words.map((_, i) => words.slice(i).join(" "));
}

/**
 * Pick the database food for a detected name, or null when the match would be a guess. In order:
 * 1. exact name or alias;
 * 2. the longest food name that ends the detected name ("tandoori roti" → "roti", "plain white rice" →
 *    "white rice") — a qualifier in front keeps the dish; a food at the start ("ghee rice") is not a match;
 * 3. the one food whose name ends with the detected name ("chai" → "masala chai"), only if unambiguous —
 *    "coffee" against black coffee, latte and cold coffee is a guess, so the model's estimate is used.
 */
export function pickFood<T extends Candidate>(detected: string, candidates: T[]): T | null {
  const n = normalize(detected);
  if (!n) return null;
  const named = candidates.map((c) => ({ c, name: normalize(c.name) }));

  const exact = named.find(
    ({ c, name }) => name === n || c.aliases.some((a) => normalize(a) === n),
  );
  if (exact) return exact.c;

  const suffixes = new Set(wordSuffixes(n));
  const head = named
    .filter(({ name }) => suffixes.has(name))
    .sort((a, b) => b.name.length - a.name.length)[0];
  if (head) return head.c;

  const specific = named.filter(({ name }) => name.endsWith(` ${n}`));
  return specific.length === 1 ? specific[0]!.c : null;
}

export interface ItemInput {
  name: string;
  quantity: number;
  unit: string;
  grams: number;
  foodId?: string;
  per100g?: DetectedItem["per100g"];
  isLiquid?: boolean;
}

export type BuiltItem = Awaited<ReturnType<MealItemsService["buildItem"]>>;

/** The columns pricing reads (no aliases/barcode/timestamps). */
export const PRICING_SELECT = {
  id: true,
  name: true,
  kcalPer100g: true,
  proteinPer100g: true,
  carbsPer100g: true,
  fatPer100g: true,
  isLiquid: true,
  units: { select: { unit: true, grams: true } },
} as const;

/** A food as pricing needs it. */
export interface PricedFood {
  id: string;
  name: string;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  isLiquid: boolean;
  units: { unit: string; grams: number }[];
}

type BuildOptions = {
  trustGrams?: boolean | "containers";
  /**
   * Whose meal this is: a food id must be one they may see (`visibleFoodTo`), so another user's
   * unreviewed label scan prices as an unknown food (the item's own estimate), never by its numbers.
   */
  userId?: string;
};

/** Name candidates read for one batch of items (several items share one query). */
const MATCH_ROWS = 500;

/** Prices meal items from the food database (read-only), falling back to the model's estimate. */
@Injectable()
export class MealItemsService {
  constructor(private readonly prisma: PrismaService) {}

  /** The food a detected name matches (see `pickFood`), or null. One query. */
  async matchFood(name: string) {
    const n = normalize(name);
    if (!n) return null;
    return pickFood(n, await this.candidates([n]));
  }

  /** Every plausible food for these normalised names, in one query. */
  private async candidates(names: string[]) {
    const unique = [...new Set(names.filter(Boolean))];
    if (!unique.length) return [];
    return this.prisma.food.findMany({
      where: {
        AND: [AI_MATCHABLE],
        OR: [
          { name: { in: [...new Set(unique.flatMap(wordSuffixes))], mode: "insensitive" } },
          { aliases: { hasSome: unique } },
          ...unique.map((n) => ({ name: { endsWith: ` ${n}`, mode: "insensitive" as const } })),
        ],
      },
      select: { ...PRICING_SELECT, aliases: true },
      take: MATCH_ROWS,
    });
  }

  /**
   * Price several items with at most two queries in parallel: one for every food id, one for every
   * name to match. `known` are foods the caller already loaded (with their units).
   */
  async buildItems(inputs: ItemInput[], options: BuildOptions = {}, known: PricedFood[] = []) {
    const byId = new Map(known.map((f) => [f.id, f]));
    const missing = [
      ...new Set(inputs.flatMap((i) => (i.foodId && !byId.has(i.foodId) ? [i.foodId] : []))),
    ];
    const names = inputs.flatMap((i) => (i.foodId ? [] : [normalize(i.name)]));
    const [foods, candidates] = await Promise.all([
      missing.length
        ? this.prisma.food.findMany({
            where: {
              id: { in: missing },
              ...(options.userId ? visibleFoodTo(options.userId) : {}),
            },
            select: PRICING_SELECT,
          })
        : [],
      this.candidates(names),
    ]);
    for (const f of foods) byId.set(f.id, f);
    return inputs.map((i) =>
      this.price(
        i,
        i.foodId ? (byId.get(i.foodId) ?? null) : pickFood(normalize(i.name), candidates),
        options,
      ),
    );
  }

  /**
   * Build a meal item with nutrition from our database (or the given estimate, flagged approximate).
   * `trustGrams` keeps the caller's grams instead of recomputing from the unit: `true` for every unit
   * (a user-set amount), `"containers"` only for units whose size varies (cup, glass, bowl…), so a
   * sachet or teaspoon keeps its standard weight.
   */
  async buildItem(input: ItemInput, options: BuildOptions = {}, known: PricedFood[] = []) {
    const [item] = await this.buildItems([input], options, known);
    return item!;
  }

  private price(input: ItemInput, food: PricedFood | null, { trustGrams = false }: BuildOptions) {
    const unitGrams = food?.units.find((u) => u.unit === normalize(input.unit))?.grams;
    const unit = normalize(input.unit);
    const keepGiven =
      trustGrams === true || (trustGrams === "containers" && !FIXED_UNITS.has(unit));
    const grams = unitGrams && !keepGiven ? unitGrams * input.quantity : input.grams;

    const per100g = food
      ? {
          kcal: food.kcalPer100g,
          protein: food.proteinPer100g,
          carbs: food.carbsPer100g,
          fat: food.fatPer100g,
        }
      : input.per100g;

    const n = per100g
      ? scaleNutrition(per100g, grams)
      : { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };

    return {
      foodId: food?.id ?? null,
      name: food?.name ?? normalize(input.name),
      quantity: input.quantity,
      unit: normalize(input.unit),
      grams,
      ...n,
      approximate: !food,
      isLiquid: food?.isLiquid ?? input.isLiquid ?? false,
    };
  }
}
