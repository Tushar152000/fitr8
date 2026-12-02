import { createHmac, randomBytes } from "node:crypto";
import type {
  RazorpayApi,
  RazorpayInvoice,
  RazorpaySubscriptionEntity,
} from "../../src/modules/billing/razorpay.js";
import { RazorpayError } from "../../src/modules/billing/razorpay.js";

/** The key secret the fake signs Checkout results with (tests sign with `checkoutSignature`). */
export const FAKE_RAZORPAY_SECRET = "fake_razorpay_key_secret";

/**
 * Stands in for Razorpay's REST API. Off by default (no keys); set `enabled`. Subscriptions live in
 * memory; tests move them along with `update` and `pay`, as Razorpay would after Checkout or a charge.
 */
export class FakeRazorpay implements RazorpayApi {
  enabled = false;
  keyId: string | null = "rzp_test_fake";
  /** Make the next calls fail (Razorpay down). */
  down = false;
  readonly plans: { id: string; period: string; amountPaise: number }[] = [];
  readonly subs = new Map<string, RazorpaySubscriptionEntity & { totalCount: number }>();
  readonly invoicesBySub = new Map<string, RazorpayInvoice[]>();
  readonly cancelled: { id: string; atCycleEnd: boolean }[] = [];
  private seq = 0;

  private check() {
    if (this.down) throw new RazorpayError("Razorpay down", 503);
  }

  /** Unique across runs too (the test database keeps earlier runs' rows). */
  private id(prefix: string) {
    this.seq += 1;
    return `${prefix}_${randomBytes(7).toString("hex")}${this.seq}`;
  }

  async createPlan(input: { period: "month" | "year"; amountPaise: number }) {
    this.check();
    const id = this.id("plan");
    this.plans.push({ id, ...input });
    return id;
  }

  async createSubscription(input: {
    planId: string;
    totalCount: number;
    startAt: Date | null;
    userId: string;
  }) {
    this.check();
    const sub = {
      id: this.id("sub"),
      planId: input.planId,
      status: "created",
      startAt: input.startAt,
      currentStart: null,
      currentEnd: null,
      chargeAt: input.startAt,
      endedAt: null,
      paidCount: 0,
      userId: input.userId,
      totalCount: input.totalCount,
    };
    this.subs.set(sub.id, sub);
    return { ...sub };
  }

  async fetchSubscription(id: string) {
    this.check();
    const sub = this.subs.get(id);
    if (!sub) throw new RazorpayError("not found", 400);
    return { ...sub };
  }

  async cancelSubscription(id: string, atCycleEnd: boolean) {
    this.check();
    const sub = this.subs.get(id);
    if (!sub) throw new RazorpayError("not found", 400);
    this.cancelled.push({ id, atCycleEnd });
    if (!atCycleEnd) Object.assign(sub, { status: "cancelled", endedAt: new Date() });
    return { ...sub };
  }

  async invoices(subscriptionId: string) {
    this.check();
    return [...(this.invoicesBySub.get(subscriptionId) ?? [])];
  }

  verifyCheckout(paymentId: string, subscriptionId: string, signature: string) {
    return checkoutSignature(paymentId, subscriptionId) === signature;
  }

  // ── Test controls ──

  update(id: string, change: Partial<RazorpaySubscriptionEntity>) {
    const sub = this.subs.get(id);
    if (!sub) throw new Error(`no fake subscription ${id}`);
    Object.assign(sub, change);
  }

  /** A successful charge: a paid invoice and one more paid cycle. */
  pay(id: string, amountPaise: number, paidAt = new Date()) {
    const sub = this.subs.get(id)!;
    sub.paidCount += 1;
    const list = this.invoicesBySub.get(id) ?? [];
    const paymentId = this.id("pay");
    list.push({ id: this.id("inv"), paymentId, status: "paid", amountPaid: amountPaise, paidAt });
    this.invoicesBySub.set(id, list);
    return paymentId;
  }
}

/** What Checkout's handler receives as `razorpay_signature`. */
export function checkoutSignature(paymentId: string, subscriptionId: string) {
  return createHmac("sha256", FAKE_RAZORPAY_SECRET)
    .update(`${paymentId}|${subscriptionId}`)
    .digest("hex");
}
