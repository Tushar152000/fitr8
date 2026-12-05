import { readFileSync } from "node:fs";
import { X509Certificate } from "node:crypto";
import { fileURLToPath } from "node:url";
import { APIException } from "@apple/app-store-server-library";
import { CompactSign, generateKeyPair, importPKCS8, type CryptoKey } from "jose";
import { describe, expect, it } from "vitest";
import { AppleStoreClient, StoreError } from "./apple-store.js";
import { APPLE_ROOT_CA_G3 } from "./apple-roots.js";

/**
 * The real App Store adapter, with Apple's own verification code (@apple/app-store-server-library)
 * running against a test certificate chain that carries Apple's extension OIDs
 * (test/fixtures/apple-test-ca, made with openssl, valid 100 years). Proves that genuine signed
 * data passes and that tampering, foreign keys, other apps and unknown environments don't.
 */

const dir = fileURLToPath(new URL("../../../test/fixtures/apple-test-ca/", import.meta.url));
const pem = (name: string) => readFileSync(dir + name, "utf8");
const der = (name: string) => new X509Certificate(pem(name)).raw;
const x5c = ["leaf.pem", "inter.pem", "root.pem"].map((n) => der(n).toString("base64"));
const leafKey = await importPKCS8(pem("leaf.p8"), "ES256");

const BUNDLE = "com.fitr8.app";
const APP_APPLE_ID = 6_700_000_001;

async function sign(
  payload: object,
  key: CryptoKey | Awaited<ReturnType<typeof importPKCS8>> = leafKey,
) {
  return new CompactSign(new TextEncoder().encode(JSON.stringify(payload)))
    .setProtectedHeader({ alg: "ES256", x5c })
    .sign(key);
}

const now = Date.now();
const transaction = (over: Record<string, unknown> = {}) => ({
  originalTransactionId: "2000000111111111",
  transactionId: "2000000222222222",
  webOrderLineItemId: "2000000033333333",
  bundleId: BUNDLE,
  productId: "fitr8_pro_yearly",
  subscriptionGroupIdentifier: "21000000",
  purchaseDate: now - 1000,
  originalPurchaseDate: now - 1000,
  expiresDate: now + 30 * 86_400_000,
  quantity: 1,
  type: "Auto-Renewable Subscription",
  appAccountToken: "3f2b8c1e-7a4d-4e2b-9c1d-0a1b2c3d4e5f",
  inAppOwnershipType: "PURCHASED",
  signedDate: now,
  environment: "Sandbox",
  transactionReason: "PURCHASE",
  storefront: "IND",
  storefrontId: "143467",
  price: 0,
  currency: "INR",
  offerType: 1,
  offerDiscountType: "FREE_TRIAL",
  ...over,
});
const renewal = (over: Record<string, unknown> = {}) => ({
  originalTransactionId: "2000000111111111",
  autoRenewProductId: "fitr8_pro_yearly",
  productId: "fitr8_pro_yearly",
  autoRenewStatus: 1,
  signedDate: now,
  environment: "Sandbox",
  recentSubscriptionStartDate: now - 1000,
  renewalDate: now + 30 * 86_400_000,
  ...over,
});

type StatusClient = NonNullable<ConstructorParameters<typeof AppleStoreClient>[0]["apiClient"]>;
function client(
  opts: { appAppleId?: number; api?: ReturnType<StatusClient>; bundleId?: string } = {},
) {
  return new AppleStoreClient({
    bundleId: opts.bundleId ?? BUNDLE,
    appAppleId: opts.appAppleId,
    keyId: "KEY123",
    issuerId: "issuer",
    privateKey: "unused: the API client is replaced",
    rootCertificates: [der("root.pem")],
    apiClient: () =>
      opts.api ?? {
        getAllSubscriptionStatuses: async () => {
          throw new Error("not expected");
        },
      },
  });
}

describe("AppleStoreClient", () => {
  it("embeds Apple Root CA - G3 (the anchor of App Store chains)", () => {
    const cert = new X509Certificate(Buffer.from(APPLE_ROOT_CA_G3, "base64"));
    expect(cert.subject).toContain("CN=Apple Root CA - G3");
    expect(cert.fingerprint256).toBe(
      "63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79",
    );
  });

  it("is off without the In-App Purchase key", () => {
    expect(new AppleStoreClient({ bundleId: BUNDLE }).enabled).toBe(false);
    expect(client().enabled).toBe(true);
  });

  it("verifies a genuine transaction and maps it", async () => {
    const tx = await client().verifyTransaction(await sign(transaction()));
    expect(tx).toEqual({
      originalTransactionId: "2000000111111111",
      transactionId: "2000000222222222",
      productId: "fitr8_pro_yearly",
      appAccountToken: "3f2b8c1e-7a4d-4e2b-9c1d-0a1b2c3d4e5f",
      environment: "SANDBOX",
      expiresDate: transaction().expiresDate,
      revocationDate: undefined,
      offerType: 1,
      offerDiscountType: "FREE_TRIAL",
      price: 0,
    });
  });

  it("refuses tampered data, a foreign signing key, another app, and environments it can't trust", async () => {
    const c = client();
    const genuine = await sign(transaction());
    const [h, , s] = genuine.split(".");
    const tampered = `${h}.${Buffer.from(JSON.stringify(transaction({ productId: "x" }))).toString("base64url")}.${s}`;
    await expect(c.verifyTransaction(tampered)).rejects.toMatchObject({ kind: "invalid" });

    const { privateKey: foreign } = await generateKeyPair("ES256");
    await expect(c.verifyTransaction(await sign(transaction(), foreign))).rejects.toMatchObject({
      kind: "invalid",
    });

    await expect(
      client({ bundleId: "com.other.app" }).verifyTransaction(genuine),
    ).rejects.toBeInstanceOf(StoreError);

    // Production data with no app Apple ID configured, and Xcode (unsigned) data: never trusted.
    await expect(
      c.verifyTransaction(await sign(transaction({ environment: "Production" }))),
    ).rejects.toMatchObject({
      kind: "invalid",
    });
    await expect(
      c.verifyTransaction(await sign(transaction({ environment: "Xcode" }))),
    ).rejects.toMatchObject({
      kind: "invalid",
    });
    // Configured for production: production data verifies.
    const prod = await client({ appAppleId: APP_APPLE_ID }).verifyTransaction(
      await sign(transaction({ environment: "Production" })),
    );
    expect(prod.environment).toBe("PRODUCTION");
  });

  it("verifies a notification and reads the subscription it is about", async () => {
    const signedTransactionInfo = await sign(transaction());
    const payload = {
      notificationType: "DID_RENEW",
      notificationUUID: "6a9d1f7c-1111-4222-8333-444455556666",
      version: "2.0",
      signedDate: now,
      data: {
        appAppleId: APP_APPLE_ID,
        bundleId: BUNDLE,
        environment: "Sandbox",
        signedTransactionInfo,
        status: 1,
      },
    };
    const n = await client().verifyNotification(await sign(payload));
    expect(n).toEqual({
      notificationUUID: "6a9d1f7c-1111-4222-8333-444455556666",
      notificationType: "DID_RENEW",
      subtype: null,
      environment: "SANDBOX",
      originalTransactionId: "2000000111111111",
      appAccountToken: "3f2b8c1e-7a4d-4e2b-9c1d-0a1b2c3d4e5f",
    });
    // For another app: refused.
    const other = { ...payload, data: { ...payload.data, bundleId: "com.other.app" } };
    await expect(client().verifyNotification(await sign(other))).rejects.toMatchObject({
      kind: "invalid",
    });
  });

  it("reads the current status from the App Store Server API, verifying what it returns", async () => {
    const signedTransactionInfo = await sign(
      transaction({ offerType: undefined, offerDiscountType: undefined, price: 2_299_000 }),
    );
    const signedRenewalInfo = await sign(renewal({ autoRenewStatus: 0 }));
    const api = {
      getAllSubscriptionStatuses: async () => ({
        environment: "Sandbox",
        bundleId: BUNDLE,
        data: [
          {
            subscriptionGroupIdentifier: "21000000",
            lastTransactions: [
              {
                originalTransactionId: "2000000111111111",
                status: 4,
                signedTransactionInfo,
                signedRenewalInfo,
              },
            ],
          },
        ],
      }),
    } as unknown as ReturnType<StatusClient>;
    const status = await client({ api }).subscriptionStatus("2000000111111111", "SANDBOX");
    expect(status).toMatchObject({
      status: 4,
      transaction: { productId: "fitr8_pro_yearly", price: 2_299_000 },
      renewal: { autoRenewStatus: 0, autoRenewProductId: "fitr8_pro_yearly" },
    });
    expect(await client({ api }).subscriptionStatus("other-id", "SANDBOX")).toBeNull();

    // Forged data inside the API response is refused, not trusted.
    const forgedApi = {
      getAllSubscriptionStatuses: async (id: string) => ({
        data: [
          {
            lastTransactions: [
              {
                originalTransactionId: id,
                status: 1,
                signedTransactionInfo: `${signedTransactionInfo}x`,
              },
            ],
          },
        ],
      }),
    } as unknown as ReturnType<StatusClient>;
    await expect(
      client({ api: forgedApi }).subscriptionStatus("2000000111111111", "SANDBOX"),
    ).rejects.toMatchObject({
      kind: "invalid",
    });
  });

  it("maps API failures: unknown (404) → null, outages → unavailable", async () => {
    const failing = (err: unknown) =>
      ({
        getAllSubscriptionStatuses: async () => {
          throw err;
        },
      }) as unknown as ReturnType<StatusClient>;
    expect(
      await client({ api: failing(new APIException(404, 4040010)) }).subscriptionStatus(
        "1",
        "SANDBOX",
      ),
    ).toBeNull();
    await expect(
      client({ api: failing(new APIException(500, 5000000)) }).subscriptionStatus("1", "SANDBOX"),
    ).rejects.toMatchObject({ kind: "unavailable" });
    await expect(
      client({ api: failing(new APIException(401)) }).subscriptionStatus("1", "SANDBOX"),
    ).rejects.toMatchObject({ kind: "unavailable" });
    await expect(
      client({ api: failing(new TypeError("fetch failed")) }).subscriptionStatus("1", "SANDBOX"),
    ).rejects.toMatchObject({
      kind: "unavailable",
    });
  });
});

describe("store product ids", () => {
  it("are the same in contracts (the app) and domain (the API)", async () => {
    const { STORE_PRODUCTS } = await import("@fitr8/contracts");
    const { APPLE_PRODUCTS, GOOGLE_PRODUCT, GOOGLE_BASE_PLANS } =
      await import("@fitr8/domain/billing");
    expect(STORE_PRODUCTS.apple).toEqual(APPLE_PRODUCTS);
    expect(STORE_PRODUCTS.google).toEqual({
      productId: GOOGLE_PRODUCT,
      basePlans: GOOGLE_BASE_PLANS,
    });
  });
});
