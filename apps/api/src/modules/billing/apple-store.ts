import { Inject } from "@nestjs/common";
import {
  APIException,
  AppStoreServerAPIClient,
  Environment,
  SignedDataVerifier,
  VerificationException,
  VerificationStatus,
  type JWSRenewalInfoDecodedPayload,
  type JWSTransactionDecodedPayload,
} from "@apple/app-store-server-library";
import { appleEnvironment, type AppleRenewal, type AppleTransaction } from "@fitr8/domain/billing";
import { APPLE_ROOT_CA_G2, APPLE_ROOT_CA_G3 } from "./apple-roots.js";

export type StoreEnvironment = "PRODUCTION" | "SANDBOX";

/** A StoreKit 2 transaction, after its signature chain to Apple's root was checked. */
export interface AppleSignedTransaction extends AppleTransaction {
  originalTransactionId: string;
  transactionId: string;
  productId: string;
  appAccountToken: string | null;
  environment: StoreEnvironment;
}

/** An App Store Server Notification V2, after its signature was checked. */
export interface AppleNotification {
  notificationUUID: string;
  notificationType: string;
  subtype: string | null;
  environment: StoreEnvironment;
  /** The subscription it is about (absent for TEST and summary notifications). */
  originalTransactionId: string | null;
  appAccountToken: string | null;
}

/** A subscription's current state from the App Store Server API (Get All Subscription Statuses). */
export interface AppleSubscriptionStatus {
  /** 1 active, 2 expired, 3 billing retry, 4 grace period, 5 revoked. */
  status: number | null;
  transaction: AppleSignedTransaction;
  renewal: AppleRenewal | null;
}

/**
 * Store failures, in two kinds: `invalid` (the data isn't a genuine purchase of this app: 422 / 400)
 * and `unavailable` (the store or the network failed: 503, try again; never "you weren't charged").
 */
export class StoreError extends Error {
  constructor(
    readonly kind: "invalid" | "unavailable",
    message: string,
  ) {
    super(message);
    this.name = "StoreError";
  }
}

/**
 * Port for the App Store. Feature code depends on this interface only; tests swap in a fake that
 * plays Apple's servers.
 */
export interface AppleStoreApi {
  /** False until the In-App Purchase key is configured (APPLE_IAP_*). */
  readonly enabled: boolean;
  /** Checks a signed transaction from the app (JWS, chain to Apple Root CA G3, our bundle id). */
  verifyTransaction(signedTransaction: string): Promise<AppleSignedTransaction>;
  /** Checks a signed notification from Apple's servers. */
  verifyNotification(signedPayload: string): Promise<AppleNotification>;
  /** The subscription's current state from Apple; null when Apple doesn't know it. */
  subscriptionStatus(
    originalTransactionId: string,
    environment: StoreEnvironment,
  ): Promise<AppleSubscriptionStatus | null>;
}

export const APPLE_STORE = Symbol("APPLE_STORE");
export const InjectAppleStore = () => Inject(APPLE_STORE);

export interface AppleStoreConfig {
  bundleId: string;
  /** App Store Connect's numeric Apple ID of the app; production data is checked against it. */
  appAppleId?: number;
  keyId?: string;
  issuerId?: string;
  /** The .p8 In-App Purchase key (PEM; `\n` escapes accepted). */
  privateKey?: string;
  /** OCSP revocation checks of Apple's certificates (on when deployed). */
  onlineChecks?: boolean;
  /** Trust anchors; Apple's roots unless a test passes its own. */
  rootCertificates?: Buffer[];
  /** Tests point the API clients elsewhere. */
  apiClient?: (
    environment: StoreEnvironment,
  ) => Pick<AppStoreServerAPIClient, "getAllSubscriptionStatuses">;
}

/** Reads a JWS payload without checking it: only to pick which verifier (environment) checks it. */
function peek(jws: string): Record<string, unknown> | null {
  try {
    const part = jws.split(".")[1];
    if (!part) return null;
    const value = JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as unknown;
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const environmentOf = (env: unknown): StoreEnvironment | null =>
  env === "Production" ? "PRODUCTION" : env === "Sandbox" ? "SANDBOX" : null;

/**
 * The App Store through Apple's own server library (@apple/app-store-server-library): signed data
 * is verified against Apple's root certificates, and the App Store Server API is called with a JWT
 * made from the In-App Purchase key. Production and Sandbox each have their own verifier and client;
 * production accepts Sandbox data too, because App Review and TestFlight buy in the Sandbox.
 */
export class AppleStoreClient implements AppleStoreApi {
  private readonly verifiers = new Map<StoreEnvironment, SignedDataVerifier>();
  private readonly clients = new Map<
    StoreEnvironment,
    Pick<AppStoreServerAPIClient, "getAllSubscriptionStatuses">
  >();

  constructor(private readonly config: AppleStoreConfig) {
    if (!this.enabled) return;
    const roots = config.rootCertificates ?? [
      Buffer.from(APPLE_ROOT_CA_G3, "base64"),
      Buffer.from(APPLE_ROOT_CA_G2, "base64"),
    ];
    const online = config.onlineChecks ?? false;
    this.verifiers.set(
      "SANDBOX",
      new SignedDataVerifier(roots, online, Environment.SANDBOX, config.bundleId),
    );
    // Production data names the app's Apple ID; without it production data can't be trusted.
    if (config.appAppleId) {
      this.verifiers.set(
        "PRODUCTION",
        new SignedDataVerifier(
          roots,
          online,
          Environment.PRODUCTION,
          config.bundleId,
          config.appAppleId,
        ),
      );
    }
    for (const env of ["PRODUCTION", "SANDBOX"] as const) {
      this.clients.set(
        env,
        config.apiClient?.(env) ??
          new AppStoreServerAPIClient(
            config.privateKey!.replace(/\\n/g, "\n"),
            config.keyId!,
            config.issuerId!,
            config.bundleId,
            env === "PRODUCTION" ? Environment.PRODUCTION : Environment.SANDBOX,
          ),
      );
    }
  }

  get enabled() {
    return Boolean(this.config.keyId && this.config.issuerId && this.config.privateKey);
  }

  private verifier(env: StoreEnvironment | null): SignedDataVerifier {
    const verifier = env ? this.verifiers.get(env) : undefined;
    if (!verifier)
      throw new StoreError("invalid", `No verifier for App Store environment ${env ?? "unknown"}`);
    return verifier;
  }

  /** Maps the library's failures to ours: a retryable check (OCSP) is "unavailable". */
  private async verify<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (err) {
      if (err instanceof StoreError) throw err;
      if (
        err instanceof VerificationException &&
        err.status === VerificationStatus.RETRYABLE_VERIFICATION_FAILURE
      ) {
        throw new StoreError("unavailable", "Couldn't check the App Store's signature right now");
      }
      const status =
        err instanceof VerificationException ? VerificationStatus[err.status] : String(err);
      throw new StoreError("invalid", `App Store data didn't verify: ${status}`);
    }
  }

  async verifyTransaction(signedTransaction: string): Promise<AppleSignedTransaction> {
    const env = environmentOf(peek(signedTransaction)?.environment);
    const tx = await this.verify(() =>
      this.verifier(env).verifyAndDecodeTransaction(signedTransaction),
    );
    return toTransaction(tx);
  }

  async verifyNotification(signedPayload: string): Promise<AppleNotification> {
    const payload = peek(signedPayload);
    const data = (payload?.data ?? payload?.summary) as { environment?: unknown } | undefined;
    const env = environmentOf(data?.environment);
    const n = await this.verify(() =>
      this.verifier(env).verifyAndDecodeNotification(signedPayload),
    );
    let tx: JWSTransactionDecodedPayload | null = null;
    if (n.data?.signedTransactionInfo) {
      tx = await this.verify(() =>
        this.verifier(env).verifyAndDecodeTransaction(n.data!.signedTransactionInfo!),
      );
    }
    return {
      notificationUUID: n.notificationUUID ?? "",
      notificationType: String(n.notificationType ?? ""),
      subtype: n.subtype ? String(n.subtype) : null,
      environment: env ?? "SANDBOX",
      originalTransactionId: tx?.originalTransactionId ?? null,
      appAccountToken: tx?.appAccountToken || null,
    };
  }

  async subscriptionStatus(
    originalTransactionId: string,
    environment: StoreEnvironment,
  ): Promise<AppleSubscriptionStatus | null> {
    const client = this.clients.get(environment);
    if (!client) throw new StoreError("unavailable", "App Store purchases aren't configured");
    let response;
    try {
      response = await client.getAllSubscriptionStatuses(originalTransactionId);
    } catch (err) {
      // 400 invalid id, 404 unknown transaction: Apple doesn't know it (in this environment).
      if (err instanceof APIException && (err.httpStatusCode === 404 || err.httpStatusCode === 400))
        return null;
      const detail =
        err instanceof APIException ? `${err.httpStatusCode} ${err.apiError ?? ""}` : String(err);
      throw new StoreError("unavailable", `App Store Server API failed: ${detail}`);
    }
    for (const group of response.data ?? []) {
      for (const item of group.lastTransactions ?? []) {
        if (item.originalTransactionId !== originalTransactionId || !item.signedTransactionInfo)
          continue;
        const verifier = this.verifier(environment);
        const tx = await this.verify(() =>
          verifier.verifyAndDecodeTransaction(item.signedTransactionInfo!),
        );
        const renewal = item.signedRenewalInfo
          ? await this.verify(() => verifier.verifyAndDecodeRenewalInfo(item.signedRenewalInfo!))
          : null;
        return {
          status: typeof item.status === "number" ? item.status : null,
          transaction: toTransaction(tx),
          renewal: renewal ? toRenewal(renewal) : null,
        };
      }
    }
    return null;
  }
}

function toTransaction(tx: JWSTransactionDecodedPayload): AppleSignedTransaction {
  if (!tx.originalTransactionId || !tx.transactionId || !tx.productId) {
    throw new StoreError("invalid", "App Store transaction is missing its ids");
  }
  return {
    originalTransactionId: tx.originalTransactionId,
    transactionId: tx.transactionId,
    productId: tx.productId,
    appAccountToken: tx.appAccountToken || null,
    environment: appleEnvironment(String(tx.environment ?? "")),
    expiresDate: tx.expiresDate,
    revocationDate: tx.revocationDate,
    offerType: typeof tx.offerType === "number" ? tx.offerType : undefined,
    offerDiscountType: tx.offerDiscountType ? String(tx.offerDiscountType) : undefined,
    price: tx.price,
  };
}

function toRenewal(r: JWSRenewalInfoDecodedPayload): AppleRenewal {
  return {
    autoRenewStatus: typeof r.autoRenewStatus === "number" ? r.autoRenewStatus : undefined,
    autoRenewProductId: r.autoRenewProductId,
    isInBillingRetryPeriod: r.isInBillingRetryPeriod,
    gracePeriodExpiresDate: r.gracePeriodExpiresDate,
  };
}
