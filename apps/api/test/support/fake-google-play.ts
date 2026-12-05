import { randomUUID } from "node:crypto";
import type { GoogleLineItem, GoogleSubscription } from "@fitr8/domain/billing";
import { StoreError } from "../../src/modules/billing/apple-store.js";
import type { GooglePlayApi, VoidedPurchase } from "../../src/modules/billing/google-play.js";

const DAY = 86_400_000;

/**
 * Plays the Google Play Developer API. `buy` makes a purchase and returns its token; `set` changes
 * what subscriptionsv2.get reports. Acknowledging flips acknowledgementState, as Google does.
 * Off until `enabled`.
 */
export class FakeGooglePlay implements GooglePlayApi {
  enabled = false;
  down = false;
  readonly packageName = "com.fitr8.app";
  readonly acknowledged: string[] = [];
  readonly getCalls: string[] = [];
  voided: VoidedPurchase[] = [];
  private readonly subs = new Map<string, GoogleSubscription>();

  reset() {
    this.enabled = false;
    this.down = false;
    this.acknowledged.length = 0;
    this.getCalls.length = 0;
    this.voided = [];
    this.subs.clear();
  }

  buy(
    opts: {
      basePlan?: "monthly" | "yearly";
      accountToken?: string | null;
      trial?: boolean;
      pending?: boolean;
      test?: boolean;
      linkedPurchaseToken?: string;
      days?: number;
    } = {},
  ): string {
    const token = `tok.${randomUUID()}`;
    const line: GoogleLineItem = {
      productId: "fitr8_pro",
      expiryTime: new Date(Date.now() + (opts.days ?? 30) * DAY).toISOString(),
      latestSuccessfulOrderId: `GPA.${randomUUID().slice(0, 18)}`,
      autoRenewingPlan: { autoRenewEnabled: true },
      offerDetails: { basePlanId: opts.basePlan ?? "yearly" },
      offerPhase: opts.trial ? { freeTrial: {} } : { basePrice: {} },
    };
    this.subs.set(token, {
      subscriptionState: opts.pending ? "SUBSCRIPTION_STATE_PENDING" : "SUBSCRIPTION_STATE_ACTIVE",
      acknowledgementState: "ACKNOWLEDGEMENT_STATE_PENDING",
      lineItems: [line],
      ...(opts.accountToken && {
        externalAccountIdentifiers: { obfuscatedExternalAccountId: opts.accountToken },
      }),
      ...(opts.test !== false && { testPurchase: {} }),
      ...(opts.linkedPurchaseToken && { linkedPurchaseToken: opts.linkedPurchaseToken }),
    });
    return token;
  }

  /** Changes what Google reports; `line` merges into the line item. */
  set(token: string, change: Partial<GoogleSubscription> & { line?: Partial<GoogleLineItem> }) {
    const sub = this.subs.get(token)!;
    const { line, ...rest } = change;
    Object.assign(sub, rest);
    if (line) sub.lineItems = [{ ...sub.lineItems![0], ...line }];
  }

  get(token: string) {
    return this.subs.get(token);
  }

  /** Invalidates the cached state of a token (Google forgot it). */
  forget(token: string) {
    this.subs.delete(token);
  }

  async getSubscription(purchaseToken: string): Promise<GoogleSubscription | null> {
    this.getCalls.push(purchaseToken);
    if (this.down) throw new StoreError("unavailable", "down");
    const sub = this.subs.get(purchaseToken);
    return sub ? structuredClone(sub) : null;
  }

  async acknowledge(productId: string, purchaseToken: string): Promise<void> {
    if (this.down) throw new StoreError("unavailable", "down");
    const sub = this.subs.get(purchaseToken);
    if (!sub || productId !== "fitr8_pro") throw new StoreError("unavailable", "400");
    sub.acknowledgementState = "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED";
    this.acknowledged.push(purchaseToken);
  }

  async voidedPurchases(): Promise<VoidedPurchase[]> {
    if (this.down) throw new StoreError("unavailable", "down");
    return this.voided;
  }
}
