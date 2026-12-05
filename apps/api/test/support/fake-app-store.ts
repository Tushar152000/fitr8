import { randomUUID } from "node:crypto";
import type {
  AppleNotification,
  AppleSignedTransaction,
  AppleStoreApi,
  AppleSubscriptionStatus,
  StoreEnvironment,
} from "../../src/modules/billing/apple-store.js";
import { StoreError } from "../../src/modules/billing/apple-store.js";

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
const unb64 = (s: string) => JSON.parse(Buffer.from(s, "base64url").toString("utf8")) as unknown;
const DAY = 86_400_000;

type Sub = AppleSubscriptionStatus & { environment: StoreEnvironment };

/**
 * Plays Apple's servers. Signed data is `header.<payload>.fake-apple`: a genuine signature to the
 * fake (anything else fails, as a forged JWS would). `buy` makes a subscription and returns the
 * transaction the app would send; `set` changes what the App Store Server API reports; `notify`
 * returns a signed notification body. Off until `enabled`.
 */
export class FakeAppleStore implements AppleStoreApi {
  enabled = false;
  /** The next calls fail as if Apple were down. */
  down = false;
  readonly statusCalls: string[] = [];
  private readonly subs = new Map<string, Sub>();

  reset() {
    this.enabled = false;
    this.down = false;
    this.statusCalls.length = 0;
    this.subs.clear();
  }

  /** A new purchase: the transaction JWS the app gets from StoreKit. */
  buy(
    opts: {
      productId?: string;
      accountToken?: string | null;
      trial?: boolean;
      environment?: StoreEnvironment;
      originalTransactionId?: string;
      days?: number;
    } = {},
  ): { jws: string; originalTransactionId: string } {
    const originalTransactionId =
      opts.originalTransactionId ?? String(Date.now()) + Math.floor(Math.random() * 1e6);
    const productId = opts.productId ?? "fitr8_pro_yearly";
    const transaction: AppleSignedTransaction = {
      originalTransactionId,
      transactionId: originalTransactionId,
      productId,
      appAccountToken: opts.accountToken ?? null,
      environment: opts.environment ?? "SANDBOX",
      expiresDate: Date.now() + (opts.days ?? 30) * DAY,
      ...(opts.trial && { offerType: 1, offerDiscountType: "FREE_TRIAL", price: 0 }),
    };
    this.subs.set(originalTransactionId, {
      status: 1,
      transaction,
      renewal: { autoRenewStatus: 1, autoRenewProductId: productId },
      environment: transaction.environment,
    });
    return { jws: this.sign(transaction), originalTransactionId };
  }

  /** The transaction JWS of an existing subscription (what "Restore" finds on the device). */
  transaction(originalTransactionId: string): string {
    return this.sign(this.subs.get(originalTransactionId)!.transaction);
  }

  /** Changes what Apple reports for a subscription. */
  set(
    originalTransactionId: string,
    change: {
      status?: number;
      transaction?: Partial<AppleSignedTransaction>;
      renewal?: Partial<NonNullable<AppleSubscriptionStatus["renewal"]>>;
    },
  ) {
    const sub = this.subs.get(originalTransactionId)!;
    if (change.status !== undefined) sub.status = change.status;
    sub.transaction = { ...sub.transaction, ...change.transaction };
    sub.renewal = { ...sub.renewal, ...change.renewal };
  }

  /** A signed App Store Server Notification V2 body. */
  notify(
    type: string,
    originalTransactionId: string | null,
    opts: { subtype?: string; uuid?: string; environment?: StoreEnvironment } = {},
  ): { signedPayload: string } {
    const sub = originalTransactionId ? this.subs.get(originalTransactionId) : undefined;
    return {
      signedPayload: this.sign({
        notificationUUID: opts.uuid ?? randomUUID(),
        notificationType: type,
        subtype: opts.subtype ?? null,
        environment: opts.environment ?? sub?.environment ?? "SANDBOX",
        originalTransactionId,
        appAccountToken: sub?.transaction.appAccountToken ?? null,
      }),
    };
  }

  private sign(payload: unknown) {
    return `${b64({ alg: "ES256" })}.${b64(payload)}.fake-apple`;
  }

  private open<T>(jws: string): T {
    const [, payload, sig] = jws.split(".");
    if (sig !== "fake-apple" || !payload) throw new StoreError("invalid", "bad signature");
    return unb64(payload) as T;
  }

  async verifyTransaction(signedTransaction: string): Promise<AppleSignedTransaction> {
    if (this.down) throw new StoreError("unavailable", "down");
    return this.open<AppleSignedTransaction>(signedTransaction);
  }

  async verifyNotification(signedPayload: string): Promise<AppleNotification> {
    if (this.down) throw new StoreError("unavailable", "down");
    return this.open<AppleNotification>(signedPayload);
  }

  async subscriptionStatus(
    originalTransactionId: string,
    environment: StoreEnvironment,
  ): Promise<AppleSubscriptionStatus | null> {
    this.statusCalls.push(originalTransactionId);
    if (this.down) throw new StoreError("unavailable", "down");
    const sub = this.subs.get(originalTransactionId);
    if (!sub || sub.environment !== environment) return null;
    return structuredClone({
      status: sub.status,
      transaction: sub.transaction,
      renewal: sub.renewal,
    });
  }
}
