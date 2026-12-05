import { Inject } from "@nestjs/common";
import { importPKCS8, SignJWT } from "jose";
import type { GoogleSubscription } from "@fitr8/domain/billing";
import { StoreError } from "./apple-store.js";

/** A voided (refunded, charged back) purchase from Google's Voided Purchases API. */
export interface VoidedPurchase {
  purchaseToken: string;
  orderId: string;
}

/**
 * Port for the Google Play Developer API. Feature code depends on this interface only; tests swap
 * in a fake that plays Google's servers.
 */
export interface GooglePlayApi {
  /** False until GOOGLE_PLAY_CREDENTIALS is set. */
  readonly enabled: boolean;
  readonly packageName: string;
  /** purchases.subscriptionsv2.get; null when Google doesn't know the token (not a purchase of this app). */
  getSubscription(purchaseToken: string): Promise<GoogleSubscription | null>;
  /** purchases.subscriptions.acknowledge (within 3 days of purchase, or Google refunds it). */
  acknowledge(productId: string, purchaseToken: string): Promise<void>;
  /** Voided subscription purchases since `since` (Google keeps 30 days). */
  voidedPurchases(since: Date): Promise<VoidedPurchase[]>;
}

export const GOOGLE_PLAY = Symbol("GOOGLE_PLAY");
export const InjectGooglePlay = () => Inject(GOOGLE_PLAY);

const API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";
const SCOPE = "https://www.googleapis.com/auth/androidpublisher";
const METADATA_TOKEN =
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";

export interface GooglePlayConfig {
  packageName: string;
  /** A service account JSON key, or `metadata` for the Cloud Run service's own account. */
  credentials?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

type ServiceAccountKey = { client_email: string; private_key: string; token_uri?: string };

/**
 * Google Play through its REST API with plain fetch (no Google SDK). Access tokens come from the
 * Cloud Run metadata server or from a service account key (a signed JWT exchanged at Google's token
 * endpoint), cached until a minute before they expire.
 */
export class GooglePlayClient implements GooglePlayApi {
  private token: { value: string; until: number } | null = null;
  private pendingToken: Promise<string> | null = null;
  private readonly key: ServiceAccountKey | null;

  constructor(private readonly config: GooglePlayConfig) {
    this.key = null;
    const creds = config.credentials?.trim();
    if (creds && creds !== "metadata") {
      try {
        const key = JSON.parse(creds) as ServiceAccountKey;
        if (!key.client_email || !key.private_key) throw new Error("missing fields");
        this.key = key;
      } catch (err) {
        throw new Error(
          `GOOGLE_PLAY_CREDENTIALS isn't a service account JSON key or "metadata": ${String(err)}`,
        );
      }
    }
  }

  get enabled() {
    return Boolean(this.config.credentials);
  }

  get packageName() {
    return this.config.packageName;
  }

  private fetch(url: string, init: RequestInit = {}) {
    return (this.config.fetch ?? fetch)(url, {
      ...init,
      signal: AbortSignal.timeout(this.config.timeoutMs ?? 10_000),
    });
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.until > Date.now()) return this.token.value;
    // One token request at a time; callers waiting together share it.
    this.pendingToken ??= this.fetchToken().finally(() => {
      this.pendingToken = null;
    });
    return this.pendingToken;
  }

  private async fetchToken(): Promise<string> {
    let res: Response;
    try {
      if (this.key) {
        const tokenUri = this.key.token_uri ?? "https://oauth2.googleapis.com/token";
        const now = Math.floor(Date.now() / 1000);
        const assertion = await new SignJWT({ scope: SCOPE })
          .setProtectedHeader({ alg: "RS256", typ: "JWT" })
          .setIssuer(this.key.client_email)
          .setAudience(tokenUri)
          .setIssuedAt(now)
          .setExpirationTime(now + 3600)
          .sign(await importPKCS8(this.key.private_key.replace(/\\n/g, "\n"), "RS256"));
        res = await this.fetch(tokenUri, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
            assertion,
          }),
        });
      } else {
        res = await this.fetch(`${METADATA_TOKEN}?scopes=${encodeURIComponent(SCOPE)}`, {
          headers: { "Metadata-Flavor": "Google" },
        });
      }
    } catch (err) {
      throw new StoreError("unavailable", `Google access token: ${String(err)}`);
    }
    if (!res.ok) throw new StoreError("unavailable", `Google access token: ${res.status}`);
    const body = (await res.json().catch(() => null)) as {
      access_token?: string;
      expires_in?: number;
    } | null;
    if (!body?.access_token) throw new StoreError("unavailable", "Google access token: no token");
    this.token = {
      value: body.access_token,
      until: Date.now() + Math.max(0, (body.expires_in ?? 3600) - 60) * 1000,
    };
    return body.access_token;
  }

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    if (!this.enabled)
      throw new StoreError("unavailable", "Google Play purchases aren't configured");
    const token = await this.accessToken();
    let res: Response;
    try {
      res = await this.fetch(`${API}/${encodeURIComponent(this.packageName)}/${path}`, {
        ...init,
        headers: { ...init.headers, Authorization: `Bearer ${token}`, Accept: "application/json" },
      });
    } catch (err) {
      throw new StoreError("unavailable", `Google Play API: ${String(err)}`);
    }
    // An expired or revoked token: drop it so the next call fetches a new one.
    if (res.status === 401) this.token = null;
    return res;
  }

  async getSubscription(purchaseToken: string): Promise<GoogleSubscription | null> {
    const res = await this.call(
      `purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`,
    );
    // 404/410: unknown or long-expired token. 400: not a valid token for this app.
    if (res.status === 404 || res.status === 410 || res.status === 400) return null;
    if (!res.ok)
      throw new StoreError("unavailable", `Google Play subscriptionsv2.get: ${res.status}`);
    return (await res.json()) as GoogleSubscription;
  }

  async acknowledge(productId: string, purchaseToken: string): Promise<void> {
    const res = await this.call(
      `purchases/subscriptions/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
    );
    if (!res.ok) throw new StoreError("unavailable", `Google Play acknowledge: ${res.status}`);
  }

  async voidedPurchases(since: Date): Promise<VoidedPurchase[]> {
    const out: VoidedPurchase[] = [];
    let page: string | undefined;
    // type=1 includes subscriptions; at most 10 pages per sweep (10,000 entries).
    for (let i = 0; i < 10; i++) {
      const query = new URLSearchParams({
        type: "1",
        startTime: String(since.getTime()),
        maxResults: "1000",
      });
      if (page) query.set("token", page);
      const res = await this.call(`purchases/voidedpurchases?${query}`);
      if (!res.ok)
        throw new StoreError("unavailable", `Google Play voidedpurchases: ${res.status}`);
      const body = (await res.json()) as {
        voidedPurchases?: { purchaseToken?: string; orderId?: string }[];
        tokenPagination?: { nextPageToken?: string };
      };
      for (const v of body.voidedPurchases ?? []) {
        if (v.purchaseToken && v.orderId)
          out.push({ purchaseToken: v.purchaseToken, orderId: v.orderId });
      }
      page = body.tokenPagination?.nextPageToken;
      if (!page) break;
    }
    return out;
  }
}
