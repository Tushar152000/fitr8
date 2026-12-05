import { Inject } from "@nestjs/common";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

/**
 * Checks that a request really is a Pub/Sub push (Google Play real-time developer notifications):
 * the Authorization header carries an ID token signed by Google, for our audience, issued to the
 * service account set on the push subscription, with a verified email.
 */
export interface PubSubPushVerifier {
  /** False until GOOGLE_RTDN_AUDIENCE and GOOGLE_RTDN_SERVICE_ACCOUNT are set. */
  readonly enabled: boolean;
  /** True when the request is a genuine push for us. Never throws for a bad token. */
  verify(authorization: string | undefined): Promise<boolean>;
}

export const PUBSUB_PUSH = Symbol("PUBSUB_PUSH");
export const InjectPubSubPush = () => Inject(PUBSUB_PUSH);

const GOOGLE_CERTS = new URL("https://www.googleapis.com/oauth2/v3/certs");

export class GooglePubSubPushVerifier implements PubSubPushVerifier {
  private readonly keys: JWTVerifyGetKey;

  constructor(
    private readonly config: {
      audience?: string;
      serviceAccount?: string;
      /** Tests pass a local key set; Google's published keys otherwise (cached by jose). */
      keys?: JWTVerifyGetKey;
    },
  ) {
    this.keys = config.keys ?? createRemoteJWKSet(GOOGLE_CERTS);
  }

  get enabled() {
    return Boolean(this.config.audience && this.config.serviceAccount);
  }

  async verify(authorization: string | undefined): Promise<boolean> {
    if (!this.enabled) return false;
    const match = /^Bearer ([A-Za-z0-9_\-.]+)$/.exec(authorization ?? "");
    if (!match) return false;
    try {
      const { payload } = await jwtVerify(match[1]!, this.keys, {
        issuer: ["https://accounts.google.com", "accounts.google.com"],
        audience: this.config.audience!,
        algorithms: ["RS256"],
      });
      return (
        payload.email_verified === true &&
        typeof payload.email === "string" &&
        payload.email.toLowerCase() === this.config.serviceAccount!.toLowerCase()
      );
    } catch {
      return false;
    }
  }
}
