import { Injectable, Logger } from "@nestjs/common";
import type { WebPeriod, WebStatus, WebSubscribeDto } from "@fitr8/contracts";
import { Prisma } from "@fitr8/db";
import {
  accessFromSubscription,
  accessFromSubscriptions,
  isTeamMember,
  LIVE_STATUSES,
  SUBSCRIPTION_CYCLES,
  trialEligible,
  WEB_TRIAL_DAYS,
  webPrice,
} from "@fitr8/domain/billing";
import { AppError, notFound } from "../../common/errors.js";
import { InjectEnv, type Env } from "../../config/config.module.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import {
  InjectRazorpay,
  RazorpayError,
  verifyWebhookSignature,
  type RazorpayApi,
  type RazorpaySubscriptionEntity,
} from "./razorpay.js";

const DAY = 86_400_000;
/** A subscription that's due (trial or period over) is re-read at most this often when asked. */
const DUE_RESYNC_MS = 5 * 60_000;
/** Any live subscription is re-read when its stored state is older than this. */
const STALE_MS = DAY;
/** Checkout that may have finished without our success call (closed tab): re-read this long. */
const OPEN_CHECKOUT_MS = DAY;

type SubRow = Prisma.RazorpaySubscriptionGetPayload<object>;

const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

const unavailable = (err: unknown) =>
  new AppError(502, "Couldn't reach the payment service. Try again in a moment.", {
    cause: err instanceof Error ? err.message : String(err),
  });

/**
 * Website Premium through Razorpay subscriptions (docs/PREMIUM.md). Owns razorpay_plans,
 * razorpay_subscriptions and razorpay_payments, and writes the user's `entitlements` row (store
 * RAZORPAY) from them. Razorpay is the source of truth: every change (checkout success, webhook,
 * a due date passing) re-reads the subscription from Razorpay's API before anything is granted, so
 * nothing the browser sends can give Premium by itself.
 */
@Injectable()
export class WebBillingService {
  private readonly logger = new Logger(WebBillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectRazorpay() private readonly razorpay: RazorpayApi,
    @InjectEnv() private readonly env: Env,
  ) {}

  get enabled() {
    return this.razorpay.enabled;
  }

  get keyId() {
    return this.razorpay.keyId;
  }

  private get environment() {
    return this.razorpay.keyId?.startsWith("rzp_live_") ? "PRODUCTION" : "SANDBOX";
  }

  /** The team's ₹1 price applies (verified sign-in email on BILLING_TEAM_EMAILS). */
  async isTeam(userId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, emailVerified: true },
    });
    return user ? isTeamMember(user, this.env.BILLING_TEAM_EMAILS) : false;
  }

  subscriptions(userId: string) {
    return this.prisma.razorpaySubscription.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
  }

  async trialEligible(userId: string, team: boolean): Promise<boolean> {
    return trialEligible(await this.subscriptions(userId), team);
  }

  /**
   * Ends the user's website subscriptions whose charge failed and is still being retried (Razorpay
   * pending, halted, paused), so they never charge later: before a new website subscription, and
   * when Premium bought in the app turns on. Throws 502 when Razorpay can't be reached.
   */
  async endRetrying(userId: string, now = new Date(), loaded?: UserSubs) {
    if (!this.enabled) return;
    const subs = loaded ?? (await this.subscriptions(userId));
    for (const s of subs.filter((h) => ["pending", "halted", "paused"].includes(h.status))) {
      try {
        await this.razorpay.cancelSubscription(s.id, false);
      } catch (err) {
        if (!(err instanceof RazorpayError && err.status === 400)) throw unavailable(err);
      }
      await this.prisma.razorpaySubscription.update({
        where: { id: s.id },
        data: { status: "cancelled", cancelAtPeriodEnd: true, endedAt: now },
      });
    }
  }

  // ── Checkout ───────────────────────────────────────────────────────────

  /**
   * POST /billing/web/subscribe: a Razorpay subscription for this user and plan, for Checkout.
   * The price is the server's (team ₹1 or the launch price). A first subscription starts with the
   * free trial (first charge on day 31). Someone with Premium that still renews gets 409; someone
   * whose Premium is ending gets a new subscription that starts charging when it ends.
   */
  async subscribe(userId: string, period: WebPeriod, now = new Date()): Promise<WebSubscribeDto> {
    if (!this.enabled) throw new AppError(503, "Premium payments aren't open yet.");
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, email: true, emailVerified: true },
    });
    if (!user) throw notFound("User");
    const team = isTeamMember(user, this.env.BILLING_TEAM_EMAILS);
    const history = await this.subscriptions(userId);
    const current = accessFromSubscriptions(history, now);
    if (current.proUntil && current.proUntil > now && current.willRenew) {
      throw new AppError(409, "You already have FITR8 Premium.");
    }
    // Premium bought in the app (App Store / Google Play) that still renews: paying here too would
    // charge twice. One that's ending: the website plan starts charging when it ends.
    const store = await this.prisma.entitlement.findUnique({
      where: { userId_source: { userId, source: "STORE" } },
      select: { proUntil: true, lifetime: true, willRenew: true, store: true },
    });
    const storeActive = store && (store.lifetime || (store.proUntil && store.proUntil > now));
    if (storeActive && (store.lifetime || store.willRenew)) {
      throw new AppError(409, `You already have FITR8 Premium through ${storeName(store.store)}.`, {
        store: store.store,
      });
    }
    // A store subscription that gives no Premium right now but will charge again by itself (a failed
    // renewal still retrying, paused, or a first payment still processing): paying here too would
    // mean paying twice once the store's charge goes through. The fix is in the store.
    const retrying = await this.prisma.storeSubscription.findFirst({
      where: { userId, status: { in: ["BILLING_RETRY", "ON_HOLD", "PAUSED", "PENDING"] } },
      select: { store: true, status: true },
    });
    if (retrying) {
      const where = storeName(retrying.store);
      throw new AppError(
        409,
        retrying.status === "PENDING"
          ? `Your FITR8 Premium payment in ${where} is still processing. Premium turns on when it goes through.`
          : retrying.status === "PAUSED"
            ? `Your FITR8 Premium from ${where} is paused. Resume it in ${where}, or cancel it there before subscribing here.`
            : `Your FITR8 Premium from ${where} is waiting on a payment. Update your payment method in ${where}, or cancel it there before subscribing here.`,
        { store: retrying.store, storeStatus: retrying.status },
      );
    }

    // A subscription whose charge failed (still retrying) would charge again later: end it first,
    // so paying again never means paying twice.
    await this.endRetrying(userId, now, history);

    // Premium that's ending: the new plan's first charge is when it ends (no gap, no double pay).
    const ends = [current.proUntil, storeActive ? store.proUntil : null].filter(
      (d): d is Date => d !== null && d > now,
    );
    const continuesFrom = ends.length ? new Date(Math.max(...ends.map((d) => d.getTime()))) : null;
    const trial = !continuesFrom && trialEligible(history, team);
    const startAt =
      continuesFrom ?? (trial ? new Date(now.getTime() + WEB_TRIAL_DAYS * DAY) : null);
    const amountPaise = webPrice(period, team);
    const planId = await this.planFor(period, amountPaise);

    const sub = await this.razorpay
      .createSubscription({
        planId,
        totalCount: SUBSCRIPTION_CYCLES[period],
        startAt,
        userId,
      })
      .catch((err) => {
        throw unavailable(err);
      });
    await this.prisma.razorpaySubscription.create({
      data: {
        id: sub.id,
        userId,
        planId,
        period,
        amountPaise,
        status: sub.status,
        trialEndsAt: trial ? startAt : null,
        currentStart: sub.currentStart,
        currentEnd: sub.currentEnd,
        chargeAt: sub.chargeAt,
        endedAt: sub.endedAt,
        paidCount: sub.paidCount,
        syncedAt: now,
      },
    });
    this.logger.log(
      `subscription ${sub.id} created: ${period} ₹${amountPaise / 100}${trial ? " (trial)" : ""}${team ? " (team)" : ""}`,
    );
    return {
      subscriptionId: sub.id,
      keyId: this.razorpay.keyId!,
      period,
      amountPaise: startAt ? 0 : amountPaise,
      trialDays: trial ? WEB_TRIAL_DAYS : 0,
      prefill: { name: user.name, email: user.email },
    };
  }

  /** The Razorpay plan for a period and price, created once and remembered. */
  private async planFor(period: WebPeriod, amountPaise: number): Promise<string> {
    const known = await this.prisma.razorpayPlan.findUnique({
      where: { period_amountPaise: { period, amountPaise } },
    });
    if (known) return known.id;
    const id = await this.razorpay
      .createPlan({
        period,
        amountPaise,
        name: `FITR8 Premium (${period === "year" ? "yearly" : "monthly"})`,
      })
      .catch((err) => {
        throw unavailable(err);
      });
    try {
      await this.prisma.razorpayPlan.create({ data: { id, period, amountPaise } });
      return id;
    } catch (err) {
      // Two first checkouts at once: keep the plan the other one stored (ours stays unused).
      if (!isUniqueViolation(err)) throw err;
      const other = await this.prisma.razorpayPlan.findUniqueOrThrow({
        where: { period_amountPaise: { period, amountPaise } },
      });
      return other.id;
    }
  }

  /**
   * POST /billing/web/verify: Checkout's success callback. The signature proves Razorpay issued it
   * for this subscription; the subscription must be this user's; then Razorpay is re-read.
   */
  async verify(
    userId: string,
    input: { subscriptionId: string; paymentId: string; signature: string },
  ) {
    if (!this.enabled) throw new AppError(503, "Premium payments aren't open yet.");
    const row = await this.prisma.razorpaySubscription.findFirst({
      where: { id: input.subscriptionId, userId },
      select: { id: true },
    });
    if (!row) throw notFound("Subscription");
    if (!this.razorpay.verifyCheckout(input.paymentId, input.subscriptionId, input.signature)) {
      throw new AppError(
        400,
        "We couldn't confirm this payment. If money was taken, it will show here shortly.",
      );
    }
    await this.sync(input.subscriptionId);
  }

  /**
   * POST /billing/web/cancel: no more charges. A paid period runs to its end; a trial keeps its
   * free days (Razorpay can't end a trial "at cycle end", so it is cancelled now and we keep the
   * trial end ourselves). 404 when nothing renews.
   */
  async cancel(userId: string, now = new Date()) {
    if (!this.enabled) throw new AppError(503, "Premium payments aren't open yet.");
    const subs = await this.prisma.razorpaySubscription.findMany({
      where: { userId, status: { in: ["authenticated", "active"] }, cancelAtPeriodEnd: false },
    });
    const renewing = subs.filter(
      (s) => accessFromSubscription(s, now).willRenew || s.status === "authenticated",
    );
    if (!renewing.length) throw notFound("Subscription");
    for (const s of renewing) {
      await this.razorpay.cancelSubscription(s.id, s.status === "active").catch((err) => {
        throw unavailable(err);
      });
      await this.prisma.razorpaySubscription.update({
        where: { id: s.id },
        data: { cancelAtPeriodEnd: true },
      });
      await this.sync(s.id);
    }
    this.logger.log(
      `subscriptions cancelled for ${userId}: ${renewing.map((s) => s.id).join(", ")}`,
    );
  }

  /**
   * Account deletion: stop every future charge now (paid time is not refunded). Throws if Razorpay
   * can't be reached, so an account is never closed while it would still be charged.
   */
  async stopAllForAccount(userId: string) {
    if (!this.enabled) return;
    const live = await this.prisma.razorpaySubscription.findMany({
      where: {
        userId,
        status: { in: ["created", "authenticated", "active", "pending", "halted", "paused"] },
      },
    });
    for (const s of live) {
      try {
        await this.razorpay.cancelSubscription(s.id, false);
      } catch (err) {
        // Already over on Razorpay's side ("not cancellable") is fine; anything else isn't.
        if (!(err instanceof RazorpayError && err.status === 400)) throw unavailable(err);
      }
      await this.prisma.razorpaySubscription.update({
        where: { id: s.id },
        data: { cancelAtPeriodEnd: true, status: "cancelled", endedAt: new Date() },
      });
    }
    if (live.length) await this.recompute(userId);
  }

  // ── State ──────────────────────────────────────────────────────────────

  /**
   * Re-reads one subscription from Razorpay, stores it and its paid invoices, and recomputes the
   * owner's Premium. Only subscriptions we created (a row exists) count.
   */
  async sync(subscriptionId: string, now = new Date()) {
    const row = await this.prisma.razorpaySubscription.findUnique({
      where: { id: subscriptionId },
    });
    if (!row) {
      this.logger.warn(`Razorpay subscription ${subscriptionId} isn't one of ours; ignored`);
      return;
    }
    // A subscription past checkout has invoices to read: fetch both at once.
    const [sub, prefetched] = await Promise.all([
      this.razorpay.fetchSubscription(subscriptionId).catch((err) => {
        throw unavailable(err);
      }),
      row.status !== "created" ? this.fetchInvoices(row.id) : null,
    ]);
    if (sub.userId && sub.userId !== row.userId) {
      this.logger.error(
        `Razorpay subscription ${sub.id} notes.userId doesn't match its owner; ignored`,
      );
      return;
    }
    await this.prisma.razorpaySubscription.update({
      where: { id: row.id },
      data: this.stateOf(sub, now),
    });
    if (sub.paidCount > 0 || sub.status !== "created")
      await this.recordPayments(row, prefetched ?? (await this.fetchInvoices(row.id)));
    await this.recompute(row.userId, now);
  }

  private stateOf(sub: RazorpaySubscriptionEntity, now: Date) {
    return {
      status: sub.status,
      currentStart: sub.currentStart,
      currentEnd: sub.currentEnd,
      chargeAt: sub.chargeAt,
      endedAt: sub.endedAt,
      paidCount: sub.paidCount,
      syncedAt: now,
    };
  }

  private fetchInvoices(subscriptionId: string) {
    return this.razorpay.invoices(subscriptionId).catch((err) => {
      throw unavailable(err);
    });
  }

  /** Paid invoices → the payments ledger (idempotent by payment id), in one transaction. */
  private async recordPayments(
    row: SubRow,
    invoices: Awaited<ReturnType<WebBillingService["fetchInvoices"]>>,
  ) {
    const paid = invoices.filter((inv) => inv.status === "paid" && inv.paymentId && inv.paidAt);
    if (!paid.length) return;
    await this.prisma.$transaction(
      paid.map((inv) =>
        this.prisma.razorpayPayment.upsert({
          where: { id: inv.paymentId! },
          create: {
            id: inv.paymentId!,
            subscriptionId: row.id,
            userId: row.userId,
            invoiceId: inv.id,
            amountPaise: inv.amountPaid,
            status: "captured",
            paidAt: inv.paidAt!,
          },
          update: { invoiceId: inv.id, amountPaise: inv.amountPaid, paidAt: inv.paidAt! },
        }),
      ),
    );
  }

  /** One payment as the webhook reports it (adds the method; the invoice sync confirms it). */
  async recordWebhookPayment(
    subscriptionId: string,
    payment: {
      id: string;
      amount: number;
      currency?: string;
      status: string;
      method?: string;
      created_at?: number;
    },
  ) {
    const row = await this.prisma.razorpaySubscription.findUnique({
      where: { id: subscriptionId },
    });
    if (!row || !payment.id.startsWith("pay_")) return;
    const paidAt = payment.created_at ? new Date(payment.created_at * 1000) : new Date();
    await this.prisma.razorpayPayment.upsert({
      where: { id: payment.id },
      create: {
        id: payment.id,
        subscriptionId: row.id,
        userId: row.userId,
        amountPaise: payment.amount,
        currency: payment.currency ?? "INR",
        status: payment.status,
        method: payment.method ?? null,
        paidAt,
      },
      update: { status: payment.status, method: payment.method ?? null },
    });
  }

  /**
   * The user's website entitlement (their WEB row) from all their website subscriptions. Store and
   * test Premium are separate rows and never touched here.
   */
  async recompute(userId: string, now = new Date()) {
    const subs = await this.subscriptions(userId);
    const access = accessFromSubscriptions(subs, now);
    const key = { userId, source: "WEB" };
    const current = await this.prisma.entitlement.findUnique({ where: { userId_source: key } });
    if (!access.proUntil && !current && !subs.some((s) => s.status !== "created")) return;
    const source = subs.find((s) => {
      const a = accessFromSubscription(s, now);
      return a.proUntil && access.proUntil && a.proUntil.getTime() === access.proUntil.getTime();
    });
    const data = {
      proUntil: access.proUntil,
      lifetime: false,
      willRenew: access.willRenew,
      store: "RAZORPAY",
      productId: source
        ? `fitr8_web_${source.period === "year" ? "yearly" : "monthly"}`
        : (current?.productId ?? null),
      periodType: source?.trialEndsAt && source.trialEndsAt > now ? "TRIAL" : "NORMAL",
      environment: this.environment,
      syncedAt: now,
    };
    await this.prisma.entitlement.upsert({
      where: { userId_source: key },
      create: { ...key, ...data },
      update: data,
    });
  }

  /**
   * Called when the user's Premium is read (GET /billing, the website page): re-reads from Razorpay
   * any subscription that is due (trial or paid period over, so a renewal or a failed charge shows
   * now even if a webhook was missed), stale, or an unfinished checkout. Never throws: Premium is
   * then read as stored.
   */
  async syncIfDue(userId: string, now = new Date(), force = false): Promise<UserSubs | undefined> {
    if (!this.enabled) return undefined;
    // Every subscription of the user (one read): the due ones are re-read, and when none is, the
    // caller can reuse the list (GET /billing's webStatus) instead of reading it again.
    const all = await this.subscriptions(userId);
    const live = new Set<string>(LIVE_STATUSES);
    const subs = all.filter((s) => live.has(s.status));
    const due = subs.filter((s) => {
      if (force) return true;
      const since = now.getTime() - s.syncedAt.getTime();
      if (s.status === "created") {
        // An unfinished checkout: re-read often at first, then less (age / 10, at least a minute).
        const age = now.getTime() - s.createdAt.getTime();
        return age < OPEN_CHECKOUT_MS && since > Math.max(60_000, age / 10);
      }
      const dueAt =
        s.status === "authenticated" ? (s.trialEndsAt ?? s.chargeAt) : (s.currentEnd ?? s.chargeAt);
      return (dueAt !== null && dueAt <= now && since > DUE_RESYNC_MS) || since > STALE_MS;
    });
    await Promise.all(
      due.map((s) =>
        this.sync(s.id, now).catch((err: Error) =>
          this.logger.warn(`Razorpay re-read of ${s.id} failed: ${err.message}`),
        ),
      ),
    );
    return due.length ? undefined : all;
  }

  /** One background re-read per user at a time (two app screens opening together share it). */
  private readonly syncing = new Map<string, Promise<UserSubs | undefined>>();

  /**
   * `syncIfDue` for reads on the app-open path (GET /billing): waits at most `capMs` for Razorpay,
   * then answers from what is stored while the re-read finishes in the background (its result
   * shows on the next read). "Check again" and the website after paying use the forced, waiting
   * re-read instead.
   */
  async syncIfDueWithin(userId: string, capMs: number): Promise<UserSubs | undefined> {
    if (!this.enabled) return undefined;
    let run = this.syncing.get(userId);
    if (!run) {
      run = this.syncIfDue(userId)
        .catch((err: Error) => {
          this.logger.warn(`Razorpay re-read failed: ${err.message}`);
          return undefined;
        })
        .finally(() => this.syncing.delete(userId));
      this.syncing.set(userId, run);
    }
    let timer: NodeJS.Timeout | undefined;
    const subs = await Promise.race([
      run,
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), capMs);
      }),
    ]);
    clearTimeout(timer);
    // The list as read, when nothing was re-read (else it changed: the caller reads it again).
    return subs;
  }

  /** What the app and website say about website Premium. */
  async webStatus(userId: string, now = new Date(), loaded?: UserSubs): Promise<WebStatus | null> {
    const subs = (loaded ?? (await this.subscriptions(userId))).filter(
      (s) => s.status !== "created",
    );
    if (!subs.length) return null;
    const access = accessFromSubscriptions(subs, now);
    if (
      subs.some((s) => ["pending", "halted"].includes(s.status)) &&
      !(access.proUntil && access.proUntil > now)
    ) {
      return "due";
    }
    if (!access.proUntil || access.proUntil <= now) return "ended";
    if (!access.willRenew) return "cancelling";
    // In the trial = payment set up, first charge still ahead (Razorpay "authenticated").
    const inTrial = subs.some(
      (s) =>
        s.status === "authenticated" &&
        s.trialEndsAt &&
        s.trialEndsAt > now &&
        accessFromSubscription(s, now).willRenew,
    );
    return inTrial ? "trial" : "active";
  }

  /** Something renews that the user could cancel. */
  async cancellable(userId: string, now = new Date()) {
    const subs = await this.prisma.razorpaySubscription.findMany({
      where: { userId, status: { in: ["authenticated", "active"] }, cancelAtPeriodEnd: false },
    });
    return subs.some(
      (s) => s.status === "authenticated" || accessFromSubscription(s, now).willRenew,
    );
  }

  async payments(userId: string) {
    const rows = await this.prisma.razorpayPayment.findMany({
      where: { userId, status: "captured" },
      orderBy: { paidAt: "desc" },
      take: 24,
      include: { subscription: { select: { period: true } } },
    });
    return rows.map((p) => ({
      id: p.id,
      amountPaise: p.amountPaise,
      paidAt: p.paidAt.toISOString(),
      period: (p.subscription?.period as WebPeriod | undefined) ?? null,
    }));
  }

  // ── Webhook ────────────────────────────────────────────────────────────

  /**
   * POST /billing/razorpay: Razorpay → us. The X-Razorpay-Signature must match the raw body
   * (RAZORPAY_WEBHOOK_SECRET). At-least-once: an event id already handled is acknowledged and
   * skipped. Subscription events re-read the subscription (authoritative, order-proof); a failure
   * answers 502 so Razorpay retries.
   */
  async handleWebhook(
    rawBody: Buffer | undefined,
    signature: string | undefined,
    eventId: string | undefined,
  ) {
    const secret = this.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret || !this.enabled) throw new AppError(503, "Payments webhook is not configured");
    if (!rawBody || !signature || !verifyWebhookSignature(rawBody, signature, secret)) {
      throw new AppError(401, "Unauthorized");
    }
    let body: {
      event?: string;
      payload?: {
        subscription?: { entity?: { id?: string } };
        payment?: {
          entity?: {
            id: string;
            amount: number;
            currency?: string;
            status: string;
            method?: string;
            created_at?: number;
          };
        };
      };
    };
    try {
      body = JSON.parse(rawBody.toString("utf8"));
    } catch {
      throw new AppError(400, "Invalid body");
    }
    const id = `razorpay:${eventId ?? ""}`;
    if (eventId && (await this.prisma.billingEvent.findUnique({ where: { id } })))
      return { ok: true as const };

    const subId = body.payload?.subscription?.entity?.id;
    let userId: string | null = null;
    if (body.event?.startsWith("subscription.") && subId) {
      const payment = body.payload?.payment?.entity;
      if (payment) await this.recordWebhookPayment(subId, payment);
      await this.sync(subId);
      userId =
        (
          await this.prisma.razorpaySubscription.findUnique({
            where: { id: subId },
            select: { userId: true },
          })
        )?.userId ?? null;
    }

    if (eventId) {
      await this.prisma.billingEvent
        .create({ data: { id, type: body.event ?? "unknown", userId } })
        .catch((err) => {
          if (!isUniqueViolation(err)) throw err;
        });
    }
    return { ok: true as const };
  }
}

/** A user's Razorpay subscription rows, newest first. */
type UserSubs = Awaited<ReturnType<WebBillingService["subscriptions"]>>;

/** "the App Store" / "Google Play", for messages about Premium bought in the app. */
function storeName(store: string | null): string {
  if (store === "APP_STORE" || store === "MAC_APP_STORE") return "the App Store";
  if (store === "PLAY_STORE") return "Google Play";
  return "the FITR8 app";
}
