import { Injectable, Logger } from "@nestjs/common";
import type { BillingDto, PlanName, TestPurchaseInput } from "@fitr8/contracts";
import { bestAccess, dailyLimits, planOf, TEST_PURCHASE_DAYS } from "@fitr8/domain/billing";
import { AppError } from "../../common/errors.js";
import { InjectEnv, type Env } from "../../config/config.module.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { StoreBillingService } from "./store-billing.service.js";
import { WebBillingService } from "./web-billing.service.js";

/** "fitr8_pro_yearly" → year; "fitr8_pro_monthly" → month (store product ids, docs/PREMIUM.md). */
export function periodOf(productId: string | null | undefined): "year" | "month" | null {
  if (!productId) return null;
  if (/year|annual/i.test(productId)) return "year";
  if (/month/i.test(productId)) return "month";
  return null;
}

/** The longest GET /billing waits for store and Razorpay re-reads before answering from the database. */
const SYNC_CAP_MS = 1500;

/**
 * FITR8 Premium (docs/PREMIUM.md). Owns entitlements and billing_events. Other modules ask it for a
 * user's plan and limits. Premium comes from three sources, each keeping its own entitlement row:
 * the App Store / Google Play (StoreBillingService), the website (WebBillingService) and, in
 * development only, test purchases.
 */
@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectEnv() private readonly env: Env,
    private readonly web: WebBillingService,
    private readonly store: StoreBillingService,
  ) {}

  /**
   * One-click test purchases (docs/PREMIUM.md "Buying"): only outside production, and only until
   * real payments are connected (Razorpay keys, or a store). Never in production (2026-12-02,
   * user: "no test Premium, nobody can bypass the payment").
   */
  get testPurchases(): boolean {
    return this.env.APP_ENV !== "production" && !this.store.enabled && !this.web.enabled;
  }

  /**
   * The entitlement that decides the user's Premium (domain `bestAccess` over their sources: the
   * website and the stores each keep a row). Test-purchase rows count only while test purchases are
   * on: once real payments are live, free Premium handed out while testing ends at once.
   */
  private async entitlement(userId: string) {
    const rows = await this.prisma.entitlement.findMany({
      where: { userId, ...(this.testPurchases ? {} : { source: { not: "TEST" } }) },
      select: { proUntil: true, lifetime: true, willRenew: true, store: true, productId: true },
    });
    return bestAccess(rows);
  }

  async plan(userId: string): Promise<PlanName> {
    return planOf(await this.entitlement(userId));
  }

  /** The caller's plan and today's limits, for quotas (scans, coach, label scans). */
  async limits(userId: string) {
    return this.limitsFor(await this.plan(userId));
  }

  private limitsFor(plan: PlanName) {
    return {
      plan,
      ...dailyLimits(plan, {
        proScans: this.env.AI_PRO_DAILY_LIMIT,
        proCoach: this.env.COACH_DAILY_LIMIT,
      }),
    };
  }

  /**
   * GET /billing: the plan, renewal and limits. Store and website Premium that is due (a renewal, a
   * failed charge, an expiry) is re-read from the store / Razorpay first (at most SYNC_CAP_MS; slower
   * re-reads finish in the background), so it shows the moment the app opens, even when a
   * notification was missed, without a slow store slowing the app. `force` re-reads everything live
   * and waits ("Check again", after a purchase, back from the website's checkout).
   */
  async billing(userId: string, { sync = true, force = false } = {}): Promise<BillingDto> {
    let subs: Awaited<ReturnType<WebBillingService["subscriptions"]>> | undefined;
    if (sync && force) {
      await Promise.all([
        this.web.syncIfDue(userId, new Date(), true),
        this.store.syncUser(userId, { force: true }),
      ]);
    } else if (sync) {
      [subs] = await Promise.all([
        this.web.syncIfDueWithin(userId, SYNC_CAP_MS),
        this.store.syncUserWithin(userId, SYNC_CAP_MS),
      ]);
    }
    const row = await this.entitlement(userId);
    const { plan, scans, coach, labelScans, barcode, reminders, workouts, dataExport } =
      this.limitsFor(planOf(row));
    return {
      plan,
      testPurchases: this.testPurchases,
      proUntil: row?.proUntil?.toISOString() ?? null,
      lifetime: row?.lifetime ?? false,
      willRenew: plan === "PRO" && (row?.willRenew ?? false),
      store: row?.store ?? null,
      storeStatus: await this.store.status(userId),
      // The subscriptions the re-read check already loaded, when it changed nothing.
      webStatus:
        row?.store === "RAZORPAY" ? await this.web.webStatus(userId, new Date(), subs) : null,
      period: plan === "PRO" ? periodOf(row?.productId) : null,
      limits: { scans, coach, labelScans, barcode, reminders, workouts, dataExport },
    };
  }

  /**
   * POST /billing/test-purchase: Premium in one tap, no money, while store billing isn't connected
   * (404 after). Gives 30 or 365 days, like the plan picked; buying again extends from today.
   */
  async testPurchase(userId: string, { period }: TestPurchaseInput): Promise<BillingDto> {
    if (!this.testPurchases) throw new AppError(404, "Test purchases are off.");
    const now = new Date();
    const proUntil = new Date(now.getTime() + TEST_PURCHASE_DAYS[period] * 86_400_000);
    const data = {
      proUntil,
      lifetime: false,
      willRenew: false,
      productId: period === "year" ? "fitr8_pro_yearly" : "fitr8_pro_monthly",
      store: "TEST",
      periodType: "NORMAL",
      environment: "TEST",
      syncedAt: now,
    };
    await this.prisma.entitlement.upsert({
      where: { userId_source: { userId, source: "TEST" } },
      create: { userId, source: "TEST", ...data },
      update: data,
    });
    this.logger.log(`test purchase: ${period} for ${userId}`);
    return this.billing(userId);
  }

  /** DELETE /billing/test-purchase: end a test purchase (back to Free). Store purchases are untouched. */
  async endTestPurchase(userId: string): Promise<BillingDto> {
    if (!this.testPurchases) throw new AppError(404, "Test purchases are off.");
    await this.prisma.entitlement.deleteMany({ where: { userId, source: "TEST" } });
    return this.billing(userId);
  }

  /** Account deletion: no website subscription may charge again (throws 502 if Razorpay is down). */
  stopRenewalsForDeletion(userId: string) {
    return this.web.stopAllForAccount(userId);
  }

  /**
   * POST /billing/refresh ("Check again", after a purchase or restore, back from the website's
   * checkout): re-reads every live store and website subscription of the account now.
   */
  refresh(userId: string): Promise<BillingDto> {
    return this.billing(userId, { force: true });
  }
}
