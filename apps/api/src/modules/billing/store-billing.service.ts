import { randomUUID } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import type { StoreConfigDto, StorePurchaseInput, StoreStatus } from "@fitr8/contracts";
import { Prisma } from "@fitr8/db";
import {
  ACCOUNT_TOKEN_RE,
  APPLE_PRODUCTS,
  appleState,
  bestAccess,
  GOOGLE_PRODUCT,
  googleAccountToken,
  googleEnvironment,
  googleLineItem,
  googleState,
  isPro,
  LIVE_STORE_STATUSES,
  storePeriod,
  type GoogleSubscription,
  type StoreName,
  type StoreState,
} from "@fitr8/domain/billing";
import { AppError } from "../../common/errors.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import {
  InjectAppleStore,
  StoreError,
  type AppleStoreApi,
  type StoreEnvironment,
} from "./apple-store.js";
import { InjectGooglePlay, type GooglePlayApi } from "./google-play.js";
import { WebBillingService } from "./web-billing.service.js";

type Row = Prisma.StoreSubscriptionGetPayload<object>;

/** A row in a live status whose period is over is re-read at most this often when asked. */
const DUE_RESYNC_MS = 5 * 60_000;
/**
 * Any live row is re-read when its stored state is older than this, so a missed notification (an
 * Apple refund, a renewal) shows within a few hours even if nobody opens the app.
 */
const STALE_MS = 3 * 3_600_000;
/** Rows re-read per worker sweep (hourly), five at a time. */
const SWEEP_BATCH = 1000;
/** How far back each sweep asks Google for voided purchases (sweeps are hourly; overlap is harmless). */
const VOIDED_LOOKBACK_MS = 3 * 24 * 3_600_000;

const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

const apple = new Set<string>(Object.values(APPLE_PRODUCTS));
const live = new Set<string>(LIVE_STORE_STATUSES);

/** Who submitted a purchase, and what we already know about it. */
interface SyncContext {
  /** The signed-in user who sent it from the app (absent for notifications and sweeps). */
  submitter?: string;
  /** Account token seen on the purchase (Apple notifications carry the transaction's). */
  accountToken?: string | null;
  /** Google: an order Google says was voided. */
  revokedOrderId?: string;
}

export interface SyncResult {
  row: Row;
  /** The subscription belongs to another FITR8 account than the submitter. */
  ownedElsewhere: boolean;
}

/**
 * In-app Premium straight from the App Store and Google Play (docs/PREMIUM.md, 2026-12-06). Owns
 * store_subscriptions and store_account_tokens, and writes the user's STORE entitlement from them.
 *
 * The stores are the source of truth. Whatever brings news — the app after a purchase or restore,
 * an App Store Server Notification, a Google Play real-time notification, a due date passing, the
 * hourly sweep — the subscription is re-read from the store's server API (App Store Server API,
 * Google Play Developer API), so the order notifications arrive in, duplicates and missed ones never
 * matter, and nothing the app sends can grant Premium by itself.
 *
 * Ownership: every purchase carries the buyer's account token (a UUID per FITR8 account). The
 * account named by the token owns the subscription; without a token it stays with its owner, or
 * goes to whoever submits it first. A subscription owned by another live account is never moved or
 * shared (409): one store subscription unlocks one FITR8 account. Erasing an account frees it.
 */
@Injectable()
export class StoreBillingService {
  private readonly logger = new Logger(StoreBillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectAppleStore() private readonly apple: AppleStoreApi,
    @InjectGooglePlay() private readonly google: GooglePlayApi,
    private readonly web: WebBillingService,
  ) {}

  /** Some store is connected (test purchases then turn off). */
  get enabled() {
    return this.apple.enabled || this.google.enabled;
  }

  // ── The app ────────────────────────────────────────────────────────────

  /** GET /billing/store: which stores the API can check, and the account's purchase token. */
  async config(userId: string): Promise<StoreConfigDto> {
    return {
      ios: this.apple.enabled,
      android: this.google.enabled,
      accountToken: await this.accountToken(userId),
    };
  }

  /** The account's token, created on first use (two requests at once agree on one). */
  async accountToken(userId: string): Promise<string> {
    const existing = await this.prisma.storeAccountToken.findUnique({ where: { userId } });
    if (existing) return existing.token;
    try {
      const row = await this.prisma.storeAccountToken.create({
        data: { userId, token: randomUUID() },
      });
      return row.token;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      const row = await this.prisma.storeAccountToken.findUniqueOrThrow({ where: { userId } });
      return row.token;
    }
  }

  /**
   * POST /billing/store/purchase: a purchase the app made or restored. Verified with the store,
   * stored, Premium recomputed. Idempotent: the app sends again until it gets an answer.
   * 422: not a genuine purchase of FITR8 Premium. 409: owned by another FITR8 account. 503: the
   * store or its API is unavailable (the app keeps the purchase and retries).
   */
  async submit(userId: string, input: StorePurchaseInput): Promise<StoreStatus> {
    let result: SyncResult | null;
    if (input.platform === "ios") {
      if (!this.apple.enabled) throw new AppError(503, "App Store purchases aren't available yet.");
      const tx = await this.guard(
        () => this.apple.verifyTransaction(input.signedTransaction),
        "App Store",
      );
      if (!apple.has(tx.productId)) throw new AppError(422, "That purchase isn't FITR8 Premium.");
      result = await this.guard(
        () =>
          this.syncApple(tx.originalTransactionId, tx.environment, {
            submitter: userId,
            accountToken: tx.appAccountToken,
          }),
        "App Store",
      );
    } else {
      if (!this.google.enabled)
        throw new AppError(503, "Google Play purchases aren't available yet.");
      result = await this.guard(
        () => this.syncGoogle(input.purchaseToken, { submitter: userId }),
        "Google Play",
      );
    }
    if (!result) throw new AppError(422, "We couldn't find that purchase with the store.");
    if (result.ownedElsewhere) {
      throw new AppError(
        409,
        "This subscription belongs to another FITR8 account. Sign in to that account to use it.",
        { reason: "store_owned_elsewhere" },
      );
    }
    return result.row.status as StoreStatus;
  }

  /** Store failures → HTTP: invalid data 422, store down 503. */
  private async guard<T>(run: () => Promise<T>, store: string): Promise<T> {
    try {
      return await run();
    } catch (err) {
      if (!(err instanceof StoreError)) throw err;
      this.logger.warn(`${store}: ${err.message}`);
      if (err.kind === "invalid")
        throw new AppError(422, "We couldn't verify that purchase with the store.");
      throw new AppError(
        503,
        `Couldn't reach ${store} to confirm your purchase. It's safe: try again in a moment.`,
      );
    }
  }

  // ── Reading the stores ─────────────────────────────────────────────────

  /**
   * Re-reads one App Store subscription (App Store Server API) and stores it. Null when Apple
   * doesn't know it. Throws StoreError when Apple can't be reached.
   */
  async syncApple(
    originalTransactionId: string,
    environment: StoreEnvironment,
    ctx: SyncContext = {},
  ): Promise<SyncResult | null> {
    const version = new Date();
    const found = await this.apple.subscriptionStatus(originalTransactionId, environment);
    if (!found) return null;
    const { transaction: tx } = found;
    if (!apple.has(tx.productId)) return null;
    const state = appleState({ status: found.status, transaction: tx, renewal: found.renewal });
    const accountToken = tx.appAccountToken ?? ctx.accountToken ?? null;
    return this.save("APP_STORE", originalTransactionId, {
      version,
      state,
      productId: tx.productId,
      period: storePeriod("APP_STORE", tx.productId),
      environment: tx.environment,
      accountToken,
      submitter: ctx.submitter,
    });
  }

  /**
   * Re-reads one Google Play purchase (subscriptionsv2.get), stores it, acknowledges it when due,
   * and retires the purchase it replaced. Null when Google doesn't know it or it isn't ours.
   */
  async syncGoogle(purchaseToken: string, ctx: SyncContext = {}): Promise<SyncResult | null> {
    const version = new Date();
    const sub = await this.google.getSubscription(purchaseToken);
    if (!sub) return null;
    const li = googleLineItem(sub);
    if (!li) return null;

    const existing = await this.find("PLAY_STORE", purchaseToken);
    const revokedOrderId = ctx.revokedOrderId ?? existing?.revokedOrderId ?? null;
    const replaced = Boolean(
      await this.prisma.storeSubscription.findFirst({
        where: { store: "PLAY_STORE", linkedExternalId: purchaseToken },
        select: { id: true },
      }),
    );
    const linked =
      sub.linkedPurchaseToken ?? sub.outOfAppPurchaseContext?.expiredPurchaseToken ?? null;
    const linkedRow = linked ? await this.find("PLAY_STORE", linked) : null;
    const state = googleState(sub, { revokedOrderId, replaced });

    const result = await this.save("PLAY_STORE", purchaseToken, {
      version,
      state,
      productId: GOOGLE_PRODUCT,
      period: storePeriod("PLAY_STORE", li.offerDetails?.basePlanId),
      environment: googleEnvironment(sub),
      accountToken: googleAccountToken(sub),
      submitter: ctx.submitter,
      linkedOwner: linkedRow?.userId ?? null,
      linkedExternalId: linked,
      revokedOrderId,
      acknowledged: sub.acknowledgementState === "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED",
    });

    // The purchase this one replaced (plan change, resubscribe) gives nothing from now on.
    if (linkedRow && linkedRow.status !== "REPLACED") {
      await this.prisma.storeSubscription.update({
        where: { id: linkedRow.id },
        data: { status: "REPLACED", accessUntil: null, willRenew: false, checkedAt: new Date() },
      });
      if (linkedRow.userId && linkedRow.userId !== result.row.userId)
        await this.recompute(linkedRow.userId);
    }

    await this.acknowledgeIfDue(result.row, sub);
    return result;
  }

  /**
   * Google refunds a purchase that isn't acknowledged within 3 days. Acknowledged once it is paid
   * (never while PENDING). A failure is logged and retried by the next read or sweep.
   */
  private async acknowledgeIfDue(row: Row, sub: GoogleSubscription) {
    if (row.acknowledged || !["ACTIVE", "GRACE"].includes(row.status)) return;
    if (sub.acknowledgementState === "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED") return;
    try {
      await this.google.acknowledge(GOOGLE_PRODUCT, row.externalId);
      row.acknowledged = true;
      await this.prisma.storeSubscription.update({
        where: { id: row.id },
        data: { acknowledged: true },
      });
    } catch (err) {
      this.logger.warn(
        `Google Play acknowledge of ${row.id} failed (retried later): ${String(err)}`,
      );
    }
  }

  private find(store: StoreName, externalId: string) {
    return this.prisma.storeSubscription.findUnique({
      where: { store_externalId: { store, externalId } },
    });
  }

  /**
   * The FITR8 account a token names, if it can own a subscription: tokens of erased accounts are
   * gone with them, and a closed account (deletion requested) owns nothing.
   */
  private async userOfToken(token: string | null | undefined): Promise<string | null> {
    if (!token || !ACCOUNT_TOKEN_RE.test(token)) return null;
    const row = await this.prisma.storeAccountToken.findUnique({
      where: { token: token.toLowerCase() },
      select: { user: { select: { id: true, deleteAfter: true } } },
    });
    return row && !row.user.deleteAfter ? row.user.id : null;
  }

  /** The account, unless it is closed (deletion requested): then it no longer holds subscriptions. */
  private async openAccount(userId: string | null | undefined): Promise<string | null> {
    if (!userId) return null;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { deleteAfter: true },
    });
    return user && !user.deleteAfter ? userId : null;
  }

  /**
   * Stores a store state, never over a newer one, decides the owner, and recomputes Premium for
   * the owner (and a previous owner).
   */
  private async save(
    store: StoreName,
    externalId: string,
    s: {
      version: Date;
      state: StoreState;
      productId: string;
      period: string | null;
      environment: string;
      accountToken: string | null;
      submitter?: string;
      linkedOwner?: string | null;
      linkedExternalId?: string | null;
      revokedOrderId?: string | null;
      acknowledged?: boolean;
    },
  ): Promise<SyncResult> {
    const existing = await this.find(store, externalId);
    // Owner: the account named by the purchase's token; else the current owner; else the owner of
    // the purchase it replaced (Google); else whoever submitted it. A closed account (deletion
    // requested, within its grace period) holds nothing: the next account to send the purchase
    // takes it. With nobody else claiming it (a notification, a re-read) it stays where it was.
    const owner =
      (await this.userOfToken(s.accountToken)) ??
      (await this.openAccount(existing?.userId)) ??
      (await this.openAccount(s.linkedOwner)) ??
      s.submitter ??
      existing?.userId ??
      null;
    const data = {
      userId: owner,
      productId: s.productId,
      period: s.period,
      status: s.state.status,
      accessUntil: s.state.accessUntil,
      expiresAt: s.state.expiresAt,
      willRenew: s.state.willRenew,
      trial: s.state.trial,
      nextPeriod: s.state.nextPeriod,
      environment: s.environment,
      accountToken: s.accountToken ?? existing?.accountToken ?? null,
      ...(s.linkedExternalId !== undefined && { linkedExternalId: s.linkedExternalId }),
      ...(s.revokedOrderId !== undefined && { revokedOrderId: s.revokedOrderId }),
      // Once acknowledged, always acknowledged (our own acknowledgement may predate Google's view).
      ...(s.acknowledged !== undefined && {
        acknowledged: s.acknowledged || Boolean(existing?.acknowledged),
      }),
      storeUpdatedAt: s.version,
      checkedAt: new Date(),
    };

    let row: Row | null = null;
    if (!existing) {
      try {
        row = await this.prisma.storeSubscription.create({ data: { store, externalId, ...data } });
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
      }
    }
    if (!row) {
      // Only over an older state: a slower read that started earlier never wins.
      const { count } = await this.prisma.storeSubscription.updateMany({
        where: { store, externalId, storeUpdatedAt: { lte: s.version } },
        data,
      });
      if (!count) {
        await this.prisma.storeSubscription.updateMany({
          where: { store, externalId },
          data: { checkedAt: new Date() },
        });
      }
      row = (await this.find(store, externalId))!;
    }

    if (existing?.userId && existing.userId !== row.userId) await this.recompute(existing.userId);
    if (row.userId) await this.recompute(row.userId);
    return {
      row,
      ownedElsewhere: Boolean(s.submitter && row.userId && row.userId !== s.submitter),
    };
  }

  // ── Premium ────────────────────────────────────────────────────────────

  /**
   * The user's STORE entitlement from all their store subscriptions (the best one decides, as
   * across sources). Website and test Premium are separate rows and never touched here. When store
   * Premium is on, website subscriptions stuck retrying a failed charge are ended, so the user is
   * never charged twice.
   */
  async recompute(userId: string, now = new Date()) {
    const rows = await this.prisma.storeSubscription.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
    });
    const key = { userId, source: "STORE" };
    if (!rows.length) {
      await this.prisma.entitlement.deleteMany({ where: key });
      return;
    }
    const best = bestAccess(
      rows.map((r) => ({ ...r, proUntil: r.accessUntil, lifetime: false })),
      now,
    )!;
    const pro = isPro(best, now);
    const data = {
      proUntil: best.accessUntil,
      lifetime: false,
      willRenew: pro && best.willRenew,
      productId:
        best.period === "year"
          ? APPLE_PRODUCTS.year
          : best.period === "month"
            ? APPLE_PRODUCTS.month
            : best.productId,
      store: best.store,
      periodType: best.trial ? "TRIAL" : "NORMAL",
      environment: best.environment,
      syncedAt: now,
    };
    try {
      await this.prisma.entitlement.upsert({
        where: { userId_source: key },
        create: { ...key, ...data },
        update: data,
      });
    } catch (err) {
      // The account was erased in the meantime.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") return;
      throw err;
    }
    if (pro) {
      await this.web
        .endRetrying(userId)
        .catch((err: Error) =>
          this.logger.warn(
            `Ending retrying website subscriptions for ${userId} failed: ${err.message}`,
          ),
        );
    }
  }

  /**
   * The status of the store subscription behind the account's store Premium (the best row), for
   * "fix your payment" messages. Null without store subscriptions.
   */
  async status(userId: string, now = new Date()): Promise<StoreStatus | null> {
    const rows = await this.prisma.storeSubscription.findMany({
      where: { userId, status: { not: "REPLACED" } },
      orderBy: { updatedAt: "desc" },
      select: { status: true, accessUntil: true },
    });
    const best = bestAccess(
      rows.map((r) => ({ ...r, proUntil: r.accessUntil, lifetime: false })),
      now,
    );
    return (best?.status as StoreStatus | undefined) ?? null;
  }

  // ── Keeping current (missed notifications) ─────────────────────────────

  /** Re-reads one stored row from its store. Never throws. */
  private async resync(row: Pick<Row, "id" | "store" | "externalId" | "environment">) {
    try {
      if (row.store === "APP_STORE") {
        if (!this.apple.enabled) return;
        await this.syncApple(
          row.externalId,
          row.environment === "PRODUCTION" ? "PRODUCTION" : "SANDBOX",
        );
      } else {
        if (!this.google.enabled) return;
        await this.syncGoogle(row.externalId);
      }
    } catch (err) {
      this.logger.warn(`Re-reading store subscription ${row.id} failed: ${String(err)}`);
    }
  }

  /** Rows that need a re-read: a live row whose period is over, an unacknowledged one, or a stale one. */
  private dueWhere(now: Date): Prisma.StoreSubscriptionWhereInput {
    return {
      status: { in: [...live] },
      OR: [
        {
          OR: [{ accessUntil: null }, { accessUntil: { lte: now } }],
          checkedAt: { lte: new Date(now.getTime() - DUE_RESYNC_MS) },
        },
        { acknowledged: false, checkedAt: { lte: new Date(now.getTime() - 60_000) } },
        { checkedAt: { lte: new Date(now.getTime() - STALE_MS) } },
      ],
    };
  }

  /**
   * Re-reads the user's due rows (GET /billing), or all their live rows when `force` ("Check
   * again", after a purchase). Never throws.
   */
  async syncUser(userId: string, { force = false, now = new Date() } = {}) {
    if (!this.enabled) return;
    const rows = await this.prisma.storeSubscription.findMany({
      where: force ? { userId, status: { in: [...live] } } : { userId, ...this.dueWhere(now) },
      select: { id: true, store: true, externalId: true, environment: true },
    });
    await Promise.all(rows.map((r) => this.resync(r)));
  }

  /** One re-read per user at a time (screens opening together share it). */
  private readonly syncing = new Map<string, Promise<void>>();

  /**
   * `syncUser` on the app-open path: waits at most `capMs` for the stores, then answers from what
   * is stored while the re-read finishes in the background.
   */
  async syncUserWithin(userId: string, capMs: number) {
    if (!this.enabled) return;
    let run = this.syncing.get(userId);
    if (!run) {
      run = this.syncUser(userId).finally(() => this.syncing.delete(userId));
      this.syncing.set(userId, run);
    }
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([run, new Promise<void>((resolve) => (timer = setTimeout(resolve, capMs)))]);
    clearTimeout(timer);
  }

  /**
   * Hourly on the worker: re-reads due rows across all users (renewals, expiries and recoveries
   * whose notification never came), then applies Google's voided purchases (refunds, chargebacks).
   */
  async sweep(now = new Date()): Promise<{ checked: number; voided: number }> {
    if (!this.enabled) return { checked: 0, voided: 0 };
    const due = await this.prisma.storeSubscription.findMany({
      where: this.dueWhere(now),
      orderBy: { checkedAt: "asc" },
      take: SWEEP_BATCH,
      select: { id: true, store: true, externalId: true, environment: true },
    });
    for (let i = 0; i < due.length; i += 5) {
      await Promise.all(due.slice(i, i + 5).map((r) => this.resync(r)));
    }
    let voided = 0;
    if (this.google.enabled) {
      try {
        for (const v of await this.google.voidedPurchases(
          new Date(now.getTime() - VOIDED_LOOKBACK_MS),
        )) {
          const row = await this.find("PLAY_STORE", v.purchaseToken);
          if (!row || row.revokedOrderId === v.orderId) continue;
          await this.applyVoided(v.purchaseToken, v.orderId);
          voided++;
        }
      } catch (err) {
        this.logger.warn(`Google Play voided purchases check failed: ${String(err)}`);
      }
    }
    return { checked: due.length, voided };
  }

  /** A Google order was voided: no Premium from it while it is the purchase's latest order. */
  async applyVoided(purchaseToken: string, orderId: string) {
    const result = await this.syncGoogle(purchaseToken, { revokedOrderId: orderId });
    if (!result) {
      // Google no longer returns it: end whatever we stored.
      const row = await this.find("PLAY_STORE", purchaseToken);
      if (!row) return;
      await this.prisma.storeSubscription.update({
        where: { id: row.id },
        data: { status: "REVOKED", accessUntil: null, willRenew: false, revokedOrderId: orderId },
      });
      if (row.userId) await this.recompute(row.userId);
    }
  }
}
