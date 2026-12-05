import { exportPKCS8, generateKeyPair, importSPKI, jwtVerify, exportSPKI } from "jose";
import { describe, expect, it } from "vitest";
import { GooglePlayClient } from "./google-play.js";

/** The real Google Play adapter against a scripted fetch: tokens, URLs, error mapping, paging. */

type Call = { url: string; init: RequestInit };
function scripted(responses: ((call: Call) => Response | Promise<Response>)[]) {
  const calls: Call[] = [];
  const fetch = (async (url: string, init: RequestInit = {}) => {
    const call = { url: String(url), init };
    calls.push(call);
    const next = responses.shift();
    if (!next) throw new Error(`unexpected call ${url}`);
    return next(call);
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const token = () => json({ access_token: "ya29.test", expires_in: 3600 });

describe("GooglePlayClient", () => {
  it("is off without credentials and refuses a malformed key at startup", () => {
    expect(new GooglePlayClient({ packageName: "com.fitr8.app" }).enabled).toBe(false);
    expect(
      new GooglePlayClient({ packageName: "com.fitr8.app", credentials: "metadata" }).enabled,
    ).toBe(true);
    expect(() => new GooglePlayClient({ packageName: "x", credentials: "{not json" })).toThrow(
      /GOOGLE_PLAY_CREDENTIALS/,
    );
  });

  it("uses the Cloud Run metadata token, caches it, and reads subscriptionsv2", async () => {
    const { fetch, calls } = scripted([
      token,
      () => json({ subscriptionState: "SUBSCRIPTION_STATE_ACTIVE" }),
      () => json({}),
    ]);
    const c = new GooglePlayClient({
      packageName: "com.fitr8.app",
      credentials: "metadata",
      fetch,
    });
    expect(await c.getSubscription("tok.a/b")).toEqual({
      subscriptionState: "SUBSCRIPTION_STATE_ACTIVE",
    });
    await c.getSubscription("tok2");
    expect(calls).toHaveLength(3); // one token, two reads
    expect(calls[0]!.url).toContain("metadata.google.internal");
    expect((calls[0]!.init.headers as Record<string, string>)["Metadata-Flavor"]).toBe("Google");
    expect(calls[1]!.url).toBe(
      "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.fitr8.app/purchases/subscriptionsv2/tokens/tok.a%2Fb",
    );
    expect((calls[1]!.init.headers as Record<string, string>).Authorization).toBe(
      "Bearer ya29.test",
    );
  });

  it("signs a JWT with a service account key for the token exchange", async () => {
    const { privateKey, publicKey } = await generateKeyPair("RS256", { extractable: true });
    const key = {
      client_email: "play@fitr8.iam.gserviceaccount.com",
      private_key: await exportPKCS8(privateKey),
    };
    const { fetch, calls } = scripted([token, () => json({})]);
    const c = new GooglePlayClient({
      packageName: "com.fitr8.app",
      credentials: JSON.stringify(key),
      fetch,
    });
    await c.getSubscription("tok");
    expect(calls[0]!.url).toBe("https://oauth2.googleapis.com/token");
    const form = new URLSearchParams(String(calls[0]!.init.body));
    expect(form.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
    const { payload } = await jwtVerify(
      form.get("assertion")!,
      await importSPKI(await exportSPKI(publicKey), "RS256"),
      {
        issuer: key.client_email,
        audience: "https://oauth2.googleapis.com/token",
      },
    );
    expect(payload.scope).toBe("https://www.googleapis.com/auth/androidpublisher");
  });

  it("maps answers: unknown tokens → null, outages → unavailable, 401 drops the cached token", async () => {
    const { fetch, calls } = scripted([
      token,
      () => json({}, 404),
      () => json({}, 410),
      () => json({}, 400),
      () => json({}, 500),
      () => json({}, 401),
      token,
      () => json({ ok: 1 }),
    ]);
    const c = new GooglePlayClient({
      packageName: "com.fitr8.app",
      credentials: "metadata",
      fetch,
    });
    expect(await c.getSubscription("a")).toBeNull();
    expect(await c.getSubscription("b")).toBeNull();
    expect(await c.getSubscription("c")).toBeNull();
    await expect(c.getSubscription("d")).rejects.toMatchObject({ kind: "unavailable" });
    await expect(c.getSubscription("e")).rejects.toMatchObject({ kind: "unavailable" });
    expect(await c.getSubscription("f")).toEqual({ ok: 1 });
    expect(calls.filter((x) => x.url.includes("metadata"))).toHaveLength(2);
  });

  it("network failures and a failing token endpoint are unavailable, never 'invalid'", async () => {
    const down = scripted([
      () => {
        throw new TypeError("fetch failed");
      },
    ]);
    const c = new GooglePlayClient({
      packageName: "p",
      credentials: "metadata",
      fetch: down.fetch,
    });
    await expect(c.getSubscription("a")).rejects.toMatchObject({ kind: "unavailable" });
    const refused = scripted([() => json({}, 403)]);
    const c2 = new GooglePlayClient({
      packageName: "p",
      credentials: "metadata",
      fetch: refused.fetch,
    });
    await expect(c2.getSubscription("a")).rejects.toMatchObject({ kind: "unavailable" });
  });

  it("acknowledges with POST and pages through voided purchases", async () => {
    const { fetch, calls } = scripted([
      token,
      () => new Response(null, { status: 204 }),
      () =>
        json({
          voidedPurchases: [{ purchaseToken: "t1", orderId: "o1" }],
          tokenPagination: { nextPageToken: "p2" },
        }),
      () =>
        json({
          voidedPurchases: [{ purchaseToken: "t2", orderId: "o2" }, { purchaseToken: "t3" }],
        }),
    ]);
    const c = new GooglePlayClient({
      packageName: "com.fitr8.app",
      credentials: "metadata",
      fetch,
    });
    await c.acknowledge("fitr8_pro", "tok");
    expect(calls[1]!.url).toMatch(/purchases\/subscriptions\/fitr8_pro\/tokens\/tok:acknowledge$/);
    expect(calls[1]!.init.method).toBe("POST");
    const since = new Date("2026-12-01T00:00:00Z");
    expect(await c.voidedPurchases(since)).toEqual([
      { purchaseToken: "t1", orderId: "o1" },
      { purchaseToken: "t2", orderId: "o2" },
    ]);
    expect(calls[2]!.url).toContain(`startTime=${since.getTime()}`);
    expect(calls[2]!.url).toContain("type=1");
    expect(calls[3]!.url).toContain("token=p2");
  });
});
