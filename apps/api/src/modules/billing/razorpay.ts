import { Inject } from "@nestjs/common";
import { createHmac } from "node:crypto";
import { safeEqual } from "../../common/crypto.js";

/**
 * Razorpay's REST API, the parts website Premium uses (docs/PREMIUM.md). A port: tests swap in a
 * fake; feature code never calls fetch. Times are Date (Razorpay sends unix seconds).
 */
export interface RazorpaySubscriptionEntity {
  id: string;
  planId: string;
  status: string;
  startAt: Date | null;
  currentStart: Date | null;
  currentEnd: Date | null;
  chargeAt: Date | null;
  endedAt: Date | null;
  paidCount: number;
  /** `notes.userId` we set at creation. */
  userId: string | null;
}

export interface RazorpayInvoice {
  id: string;
  paymentId: string | null;
  status: string;
  amountPaid: number;
  paidAt: Date | null;
}

export interface RazorpayApi {
  /** False without RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET. */
  readonly enabled: boolean;
  /** Public key id for Checkout. */
  readonly keyId: string | null;
  createPlan(input: {
    period: "month" | "year";
    amountPaise: number;
    name: string;
  }): Promise<string>;
  createSubscription(input: {
    planId: string;
    totalCount: number;
    startAt: Date | null;
    userId: string;
  }): Promise<RazorpaySubscriptionEntity>;
  fetchSubscription(id: string): Promise<RazorpaySubscriptionEntity>;
  cancelSubscription(id: string, atCycleEnd: boolean): Promise<RazorpaySubscriptionEntity>;
  invoices(subscriptionId: string): Promise<RazorpayInvoice[]>;
  /** Checkout's success signature: HMAC-SHA256(paymentId|subscriptionId, key secret). */
  verifyCheckout(paymentId: string, subscriptionId: string, signature: string): boolean;
}

export const RAZORPAY = Symbol("RAZORPAY");
export const InjectRazorpay = () => Inject(RAZORPAY);

export class RazorpayError extends Error {
  override name = "RazorpayError";
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

/** Webhook signature: HMAC-SHA256 of the exact raw body with the webhook secret, hex. */
export function verifyWebhookSignature(
  rawBody: Buffer,
  signature: string,
  secret: string,
): boolean {
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeEqual(expected, signature);
}

const date = (s: unknown) => (typeof s === "number" && s > 0 ? new Date(s * 1000) : null);

type RawSubscription = {
  id: string;
  plan_id: string;
  status: string;
  start_at?: number | null;
  current_start?: number | null;
  current_end?: number | null;
  charge_at?: number | null;
  ended_at?: number | null;
  paid_count?: number | null;
  notes?: Record<string, unknown> | unknown[] | null;
};

export function toSubscription(raw: RawSubscription): RazorpaySubscriptionEntity {
  const notes = raw.notes && !Array.isArray(raw.notes) ? raw.notes : {};
  return {
    id: raw.id,
    planId: raw.plan_id,
    status: raw.status,
    startAt: date(raw.start_at),
    currentStart: date(raw.current_start),
    currentEnd: date(raw.current_end),
    chargeAt: date(raw.charge_at),
    endedAt: date(raw.ended_at),
    paidCount: raw.paid_count ?? 0,
    userId: typeof notes.userId === "string" ? notes.userId : null,
  };
}

export class RazorpayClient implements RazorpayApi {
  constructor(
    private readonly config: {
      keyId?: string;
      keySecret?: string;
      fetch?: typeof fetch;
      timeoutMs?: number;
      baseUrl?: string;
    },
  ) {}

  get enabled() {
    return Boolean(this.config.keyId && this.config.keySecret);
  }

  get keyId() {
    return this.config.keyId ?? null;
  }

  private async call<T>(method: "GET" | "POST", path: string, body?: object): Promise<T> {
    if (!this.enabled) throw new RazorpayError("Razorpay is not configured", 0);
    const auth = Buffer.from(`${this.config.keyId}:${this.config.keySecret}`).toString("base64");
    const res = await (this.config.fetch ?? fetch)(
      `${this.config.baseUrl ?? "https://api.razorpay.com/v1"}${path}`,
      {
        method,
        headers: {
          Authorization: `Basic ${auth}`,
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(this.config.timeoutMs ?? 15_000),
      },
    );
    const json = (await res.json().catch(() => ({}))) as {
      error?: { code?: string; description?: string };
    };
    if (!res.ok) {
      throw new RazorpayError(
        `Razorpay ${method} ${path.split("?")[0]} → ${res.status}: ${json.error?.description ?? "error"}`,
        res.status,
        json.error?.code,
      );
    }
    return json as T;
  }

  async createPlan({
    period,
    amountPaise,
    name,
  }: {
    period: "month" | "year";
    amountPaise: number;
    name: string;
  }) {
    const plan = await this.call<{ id: string }>("POST", "/plans", {
      period: period === "year" ? "yearly" : "monthly",
      interval: 1,
      item: { name, amount: amountPaise, currency: "INR" },
      notes: { app: "fitr8", period, amountPaise: String(amountPaise) },
    });
    return plan.id;
  }

  async createSubscription(input: {
    planId: string;
    totalCount: number;
    startAt: Date | null;
    userId: string;
  }) {
    const raw = await this.call<RawSubscription>("POST", "/subscriptions", {
      plan_id: input.planId,
      total_count: input.totalCount,
      quantity: 1,
      customer_notify: 1,
      ...(input.startAt ? { start_at: Math.floor(input.startAt.getTime() / 1000) } : {}),
      notes: { userId: input.userId, app: "fitr8" },
    });
    return toSubscription(raw);
  }

  async fetchSubscription(id: string) {
    return toSubscription(
      await this.call<RawSubscription>("GET", `/subscriptions/${encodeURIComponent(id)}`),
    );
  }

  async cancelSubscription(id: string, atCycleEnd: boolean) {
    return toSubscription(
      await this.call<RawSubscription>("POST", `/subscriptions/${encodeURIComponent(id)}/cancel`, {
        cancel_at_cycle_end: atCycleEnd ? 1 : 0,
      }),
    );
  }

  async invoices(subscriptionId: string) {
    const page = await this.call<{
      items?: {
        id: string;
        payment_id?: string | null;
        status: string;
        amount_paid?: number | null;
        paid_at?: number | null;
      }[];
    }>("GET", `/invoices?subscription_id=${encodeURIComponent(subscriptionId)}&count=100`);
    return (page.items ?? []).map((i) => ({
      id: i.id,
      paymentId: i.payment_id ?? null,
      status: i.status,
      amountPaid: i.amount_paid ?? 0,
      paidAt: date(i.paid_at),
    }));
  }

  verifyCheckout(paymentId: string, subscriptionId: string, signature: string) {
    if (!this.config.keySecret) return false;
    const expected = createHmac("sha256", this.config.keySecret)
      .update(`${paymentId}|${subscriptionId}`)
      .digest("hex");
    return safeEqual(expected, signature);
  }
}
