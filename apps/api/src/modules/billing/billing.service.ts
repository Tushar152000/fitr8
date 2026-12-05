import { Injectable, Logger } from "@nestjs/common";
import {
  RevenueCatWebhookSchema,
  type BillingDto,
  type PlanName,
  type TestPurchaseInput,
} from "@fitr8/contracts";
import { Prisma } from "@fitr8/db";
import {
  accessFromEvent,
  bestAccess,
  dailyLimits,
  planOf,
  TEST_PURCHASE_DAYS,
  type AccessChange,
} from "@fitr8/domain/billing";
import { safeEqual } from "../../common/crypto.js";
import { AppError } from "../../common/errors.js";
import { InjectEnv, type Env } from "../../config/config.module.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { InjectRevenueCat, type RevenueCatApi } from "./revenuecat.js";
import { WebBillingService } from "./web-billing.service.js";

type Meta = {
  productId?: string | null;
  store?: string | null;
  periodType?: string | null;
  environment?: string | null;
};

/** "fitr8_pro_yearly" → year; "fitr8_pro_monthly" → month (store product ids, docs/PREMIUM.md). */
export function periodOf(productId: string | null | undefined): "year" | "month" | null {
  if (!productId) return null;
  if (/year|annual/i.test(productId)) return "year";
  if (/month/i.test(productId)) return "month";
  return null;
}

/** RevenueCat anonymous ids aren't our users; ours are cuid ids set with Purchases.logIn(userId). */
/** The longest GET /billing waits for a Razorpay re-read before answering from the database. */
const WEB_SYNC_CAP_MS = 1500;
const isOurId = (id: string) => /^c[a-z0-9]{20,32}$/.test(id);
const isFkViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003";
const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/**
 * FITR8 Pro (docs/PREMIUM.md). Owns entitlements and billing_events. Other modules ask it for a
 * user's plan and limits; RevenueCat tells it about purchases (webhook, or REST after a purchase).
 */
@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectRevenueCat() private readonly revenueCat: RevenueCatApi,
    @InjectEnv() private readonly env: Env,
    private readonly web: WebBillingService,
  ) {}

  /**
   * One-click test purchases (docs/PREMIUM.md "Buying"): only outside production, and only until
   * real payments are connected (Razorpay keys, or RevenueCat). Never in production (2026-12-02,
   * user: "no test Premium, nobody can bypass the payment").
   */
  get testPurchases(): boolean {
    return this.env.APP_ENV !== "production" && !this.revenueCat.enabled && !this.web.enabled;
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
   * GET /billing: the plan, renewal and limits. Website Premium that is due (a renewal or a failed
   * charge) is re-read from Razorpay first (at most WEB_SYNC_CAP_MS; slower re-reads finish in the
   * background), so it shows the moment the app or site opens without Razorpay slowing the app.
   */
  async billing(userId: string, { syncWeb = true, forceWeb = false } = {}): Promise<BillingDto> {
    let subs: Awaited<ReturnType<WebBillingService["subscriptions"]>> | undefined;
    if (syncWeb && forceWeb) await this.web.syncIfDue(userId, new Date(), true);
    else if (syncWeb) subs = await this.web.syncIfDueWithin(userId, WEB_SYNC_CAP_MS);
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

  /** After a purchase or "Restore purchases" in the app: read RevenueCat now, don't wait for the webhook. */
  async refresh(userId: string): Promise<BillingDto> {
    if (this.revenueCat.enabled) await this.syncFromRevenueCat(userId);
    // Back from the website's Premium page: read every live website subscription now.
    return this.billing(userId, { forceWeb: true });
  }

  // ── Webhook ────────────────────────────────────────────────────────────

  /**
   * RevenueCat's webhook. The Authorization header must equal REVENUECAT_WEBHOOK_AUTH. Deliveries
   * are at-least-once: an event id we've handled is acknowledged and skipped. With a secret key we
   * re-read every affected customer from RevenueCat (their advice); without one, the event's own
   * fields are applied, never over a newer state.
   */
  async handleWebhook(authorization: string | undefined, body: unknown): Promise<{ ok: true }> {
    const expected = this.env.REVENUECAT_WEBHOOK_AUTH;
    if (!expected) throw new AppError(503, "Billing webhook is not configured");
    if (!authorization || !safeEqual(authorization, expected))
      throw new AppError(401, "Unauthorized");

    const { event } = RevenueCatWebhookSchema.parse(body);
    if (await this.prisma.billingEvent.findUnique({ where: { id: event.id } })) return { ok: true };

    const ids = [
      ...new Set(
        [
          event.app_user_id,
          event.original_app_user_id,
          ...(event.aliases ?? []),
          ...(event.transferred_from ?? []),
          ...(event.transferred_to ?? []),
        ].filter((id): id is string => Boolean(id) && isOurId(id!)),
      ),
    ];

    if (event.type !== "TEST") {
      if (this.revenueCat.enabled) {
        for (const id of ids) await this.syncFromRevenueCat(id);
      } else {
        const change = accessFromEvent(event, this.env.REVENUECAT_ENTITLEMENT);
        const target = event.app_user_id && isOurId(event.app_user_id) ? event.app_user_id : null;
        if (change && target) {
          await this.apply(target, change, new Date(event.event_timestamp_ms), {
            productId: event.product_id,
            store: event.store,
            periodType: event.period_type,
            environment: event.environment,
          });
        } else if (event.type === "TRANSFER") {
          this.logger.warn("TRANSFER needs REVENUECAT_SECRET_KEY to resolve; skipped");
        }
      }
    }

    await this.prisma.billingEvent
      .create({ data: { id: event.id, type: event.type, userId: ids[0] ?? null } })
      .catch((err) => {
        if (!isUniqueViolation(err)) throw err;
      });
    return { ok: true };
  }

  /** Re-reads one customer from RevenueCat and stores the result (authoritative, newest). */
  async syncFromRevenueCat(userId: string) {
    const access = await this.revenueCat.subscriberAccess(userId).catch((err: Error) => {
      throw new AppError(502, "Couldn't check your subscription. Try again in a moment.", {
        cause: err.message,
      });
    });
    const now = new Date();
    if (access) {
      const { productId, store, periodType, environment, ...change } = access;
      await this.apply(userId, change, now, { productId, store, periodType, environment });
    } else {
      // No Pro at RevenueCat: end the store access we stored (refund, expiry, transfer away). The
      // website's Premium is its own row and stays.
      await this.prisma.entitlement.updateMany({
        where: { userId, source: "STORE" },
        data: { proUntil: null, lifetime: false, willRenew: false, syncedAt: now },
      });
    }
  }

  /**
   * Stores a store (RevenueCat) access change unless a newer one is already stored. Only the
   * user's STORE row: website Premium is never touched. Unknown users are ignored.
   */
  private async apply(userId: string, change: AccessChange, at: Date, meta: Meta) {
    const key = { userId, source: "STORE" };
    const current = await this.prisma.entitlement.findUnique({ where: { userId_source: key } });
    if (current && current.syncedAt > at) return;
    const data = {
      proUntil: change.proUntil,
      lifetime: change.lifetime,
      willRenew: change.willRenew,
      productId: meta.productId ?? current?.productId ?? null,
      store: meta.store ?? current?.store ?? null,
      periodType: meta.periodType ?? current?.periodType ?? null,
      environment: meta.environment ?? current?.environment ?? null,
      syncedAt: at,
    };
    try {
      await this.prisma.entitlement.upsert({
        where: { userId_source: key },
        create: { ...key, ...data },
        update: data,
      });
    } catch (err) {
      if (isFkViolation(err)) return this.logger.warn(`Billing event for unknown user ${userId}`);
      throw err;
    }
  }
}
