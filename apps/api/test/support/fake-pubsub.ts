import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { GooglePubSubPushVerifier } from "../../src/modules/billing/pubsub-push.js";

export const RTDN_AUDIENCE = "https://api.test.fitr8/api/billing/google";
export const RTDN_SERVICE_ACCOUNT = "play-rtdn@fitr8-test.iam.gserviceaccount.com";

/**
 * Google's Pub/Sub push signing, with a local key: the real verifier (GooglePubSubPushVerifier)
 * checks tokens from `token()` exactly as it checks Google's.
 */
export class FakePubSub {
  private key!: CryptoKey;
  verifier!: GooglePubSubPushVerifier;

  static async create() {
    const pubsub = new FakePubSub();
    const { privateKey, publicKey } = await generateKeyPair("RS256");
    pubsub.key = privateKey;
    const jwk = { ...(await exportJWK(publicKey)), kid: "test", alg: "RS256" };
    pubsub.verifier = new GooglePubSubPushVerifier({
      audience: RTDN_AUDIENCE,
      serviceAccount: RTDN_SERVICE_ACCOUNT,
      keys: createLocalJWKSet({ keys: [jwk] }),
    });
    return pubsub;
  }

  /** An Authorization header as Pub/Sub sends it; override claims to forge a bad one. */
  async authorization(claims: Record<string, unknown> = {}, key: CryptoKey = this.key) {
    const jwt = await new SignJWT({ email: RTDN_SERVICE_ACCOUNT, email_verified: true, ...claims })
      .setProtectedHeader({ alg: "RS256", kid: "test" })
      .setIssuer((claims.iss as string) ?? "https://accounts.google.com")
      .setAudience((claims.aud as string) ?? RTDN_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime((claims.exp as number) ?? "1h")
      .sign(key);
    return `Bearer ${jwt}`;
  }

  /** A push body for a developer notification. */
  static body(notification: Record<string, unknown>, messageId = String(Math.random()).slice(2)) {
    const data = Buffer.from(
      JSON.stringify({
        version: "1.0",
        packageName: "com.fitr8.app",
        eventTimeMillis: String(Date.now()),
        ...notification,
      }),
    ).toString("base64");
    return {
      message: { data, messageId, publishTime: new Date().toISOString() },
      subscription: "projects/x/subscriptions/rtdn",
    };
  }
}
