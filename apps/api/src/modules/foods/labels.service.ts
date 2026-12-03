import { Inject, Injectable } from "@nestjs/common";
import { randomBytes } from "node:crypto";
import type { LabelRead, LabelSaveInput, LabelScanInput } from "@fitr8/contracts";
import type { Prisma } from "@fitr8/db";
import { normalizeBarcode } from "@fitr8/domain/barcode";
import { labelAddsUp } from "@fitr8/domain/label";
import { AppError, notFound } from "../../common/errors.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { StorageService } from "../../infra/storage/storage.service.js";
import { FOOD_EXTRACTOR, type FoodExtractor } from "../ai/index.js";
import { MealItemsService, PRICING_SELECT } from "../meals/meal-items.service.js";
import { MealsService } from "../meals/meals.service.js";
import { BillingService } from "../billing/billing.service.js";
import { ScanQuotaService } from "../meals/scan-quota.service.js";
import { UsersService } from "../users/users.service.js";
import { proRequired } from "../billing/pro-required.js";

/** Nutrition-label photos → a LabelScan the user checks (7g) → their own unreviewed Food, logged to a meal. */
@Injectable()
export class LabelsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly quota: ScanQuotaService,
    private readonly billing: BillingService,
    private readonly items: MealItemsService,
    private readonly meals: MealsService,
    private readonly users: UsersService,
    @Inject(FOOD_EXTRACTOR) private readonly extractor: FoodExtractor,
  ) {}

  /**
   * Design 7f: read a nutrition-label photo into a LabelScan. Uses 1 photo scan, unless the photo
   * isn't a label (then nothing counts and the user is asked to retake it).
   */
  async scan(userId: string, input: LabelScanInput) {
    if (!input.photoKey.startsWith(`meals/${userId}/`)) {
      throw new AppError(403, "Photo does not belong to you");
    }
    if (!(await this.billing.limits(userId)).labelScans) {
      throw proRequired("label_scan", "Reading nutrition labels is part of FITR8 Premium.");
    }
    // Start reading the photo while the scan is reserved (atomic: parallel scans can't pass the
    // limit). The scan is given back below if the photo isn't a label or reading it fails.
    const image = this.storage.getImage(input.photoKey);
    image.catch(() => undefined);
    await this.quota.reserveScan(userId);

    const started = Date.now();
    let read: LabelRead;
    try {
      const result = await this.extractor.readNutritionLabel({ image: await image });
      read = result.data;
      await this.prisma.aiCall.create({
        data: {
          userId,
          type: "LABEL_SCAN",
          provider: result.usage.provider,
          model: result.usage.model,
          tokensIn: result.usage.tokensIn,
          tokensOut: result.usage.tokensOut,
          latencyMs: result.usage.latencyMs,
          success: true,
          countsAsScan: read.isLabel,
        },
      });
    } catch (err) {
      await this.quota.refundScan(userId);
      await this.prisma.aiCall.create({
        data: {
          userId,
          type: "LABEL_SCAN",
          provider: this.extractor.name,
          model: "unknown",
          latencyMs: Date.now() - started,
          success: false,
          error: (err instanceof Error ? err.message : String(err)).slice(0, 500),
        },
      });
      throw new AppError(502, "We couldn't read the label. Try again, or type it instead.");
    }

    if (!read.isLabel) {
      await this.quota.refundScan(userId);
      throw new AppError(422, "That doesn't look like a nutrition table. This didn't use a scan.");
    }

    const scan = await this.prisma.labelScan.create({
      data: {
        userId,
        photoKey: input.photoKey,
        barcode: input.barcode ? normalizeBarcode(input.barcode) : null,
        name: input.name?.trim() || read.productName?.trim() || null,
        extracted: read as unknown as Prisma.InputJsonValue,
      },
    });
    return { id: scan.id };
  }

  /** Design 7g data: the values the AI read from a label photo, for the user to check. */
  async get(userId: string, id: string) {
    const scan = await this.ownedScan(userId, id);
    const read = scan.extracted as unknown as LabelRead;
    return {
      id: scan.id,
      name: scan.name ?? read.productName ?? "",
      per100g: read.per100g,
      servingSizeG: read.servingSizeG ?? null,
      servingLabel: read.servingLabel ?? null,
    };
  }

  /**
   * Design 7g "Save and add": create a Food from the checked values, linked to the barcode, and log
   * it to the meal. When the numbers add up (energy matches 4P + 4C + 9F), it's shared with everyone
   * at once, so the next person who scans this barcode gets it; otherwise only its author sees it.
   */
  async save(userId: string, scanId: string, input: LabelSaveInput) {
    // Check the day before creating the food, so a bad date leaves nothing behind.
    const day = await this.users.mealDate(userId, input.date);
    // One save per scan at a time: a double tap returns the first save's meal, and the food made
    // from the scan is made once and reused.
    return this.prisma.serialized(`label-save:${scanId}`, async (tx) => {
      const scan = await tx.labelScan.findFirst({ where: { id: scanId, userId } });
      if (!scan) throw notFound("Label scan");
      if (scan.mealLogId) {
        const logged = await tx.mealLog.findFirst({
          where: { id: scan.mealLogId, userId },
          select: { id: true },
        });
        if (logged) return { id: logged.id };
      }
      const existing = scan.foodId
        ? await tx.food.findUnique({ where: { id: scan.foodId }, select: PRICING_SELECT })
        : null;
      const food = existing ?? (await this.createFood(tx, userId, scan, input));

      const item = await this.items.buildItem(
        {
          foodId: food.id,
          name: food.name,
          quantity: input.quantity,
          unit: input.unit,
          grams: input.grams,
        },
        { trustGrams: true },
        [food],
      );
      // In this transaction: the meal's item references the food created just above.
      const log = await this.meals.createConfirmed(
        userId,
        {
          mealType: input.mealType,
          date: day,
          source: "PHOTO",
          photoKey: scan.photoKey,
          items: [item],
        },
        tx,
      );
      await tx.labelScan.update({
        where: { id: scan.id },
        data: { foodId: food.id, mealLogId: log.id },
      });
      return { id: log.id };
    });
  }

  /**
   * The Food for a checked label, linked to the barcode. When the numbers add up (energy matches
   * 4P + 4C + 9F), it's shared with everyone at once, so the next person who scans this barcode
   * gets it; otherwise only its author sees it. Names are unique: a taken name gets the barcode (or
   * scan id) appended, then a random tag.
   */
  private async createFood(
    tx: Prisma.TransactionClient,
    userId: string,
    scan: { id: string; barcode: string | null },
    input: LabelSaveInput,
  ) {
    const extracted = (
      await tx.labelScan.findUniqueOrThrow({ where: { id: scan.id }, select: { extracted: true } })
    ).extracted as unknown as LabelRead;
    const shared = labelAddsUp({
      kcal: input.per100g.kcal,
      protein: input.per100g.protein,
      carbs: input.per100g.carbs,
      fat: input.per100g.fat,
    }).ok;
    // Barcode is unique. A shared scan takes it over from an unshared one (numbers that don't add
    // up, nobody else can see it); otherwise skip linking if another food already holds it.
    const holder = scan.barcode
      ? await tx.food.findUnique({
          where: { barcode: scan.barcode },
          select: { id: true, verified: true },
        })
      : null;
    if (holder && !holder.verified && shared) {
      await tx.food.update({ where: { id: holder.id }, data: { barcode: null } });
    }
    const barcodeFree = Boolean(scan.barcode) && (!holder || (!holder.verified && shared));
    const name = await this.freeName(tx, input.name.trim(), scan.barcode ?? scan.id.slice(-6));

    return tx.food.create({
      data: {
        name,
        source: "LABEL_SCAN",
        verified: shared,
        submittedById: userId,
        barcode: barcodeFree ? scan.barcode : null,
        kcalPer100g: input.per100g.kcal,
        proteinPer100g: input.per100g.protein,
        carbsPer100g: input.per100g.carbs,
        fatPer100g: input.per100g.fat,
        sugarPer100g: extracted.per100g.sugar ?? null,
        sodiumMgPer100g: extracted.per100g.sodiumMg ?? null,
        servingSizeG: input.servingSizeG ?? null,
        servingLabel: input.servingLabel ?? null,
        isLiquid: input.isLiquid,
        units: input.servingSizeG
          ? { create: [{ unit: "serving", grams: input.servingSizeG }] }
          : undefined,
      },
      select: PRICING_SELECT,
    });
  }

  /** `name`, else `name · tag`, else `name · tag-xxxx` (random) — the first one no food has. */
  private async freeName(tx: Prisma.TransactionClient, name: string, tag: string) {
    const options = [name, `${name} · ${tag}`];
    for (let i = 0; i < 5; i++) options.push(`${name} · ${tag}-${randomBytes(2).toString("hex")}`);
    const taken = new Set(
      (await tx.food.findMany({ where: { name: { in: options } }, select: { name: true } })).map(
        (f) => f.name,
      ),
    );
    const free = options.find((o) => !taken.has(o));
    if (!free) throw new AppError(409, "That name is taken. Try another name.");
    return free;
  }

  private async ownedScan(userId: string, id: string) {
    const scan = await this.prisma.labelScan.findFirst({ where: { id, userId } });
    if (!scan) throw notFound("Label scan");
    return scan;
  }
}
