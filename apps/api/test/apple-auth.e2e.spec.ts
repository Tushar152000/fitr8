import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AppleIdentity } from "../src/modules/auth/apple/apple-id.js";
import { createTestApp, type TestApp } from "./support/app.js";

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());

const rawNonce = () => randomBytes(24).toString("hex");
const hashed = (n: string) => createHash("sha256").update(n).digest("hex");
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** What the iOS app does: Apple sheet (with the hashed nonce) → POST /api/auth/apple. */
async function signInWithApple(
  identity: Partial<Omit<AppleIdentity, "nonce">> = {},
  fullName?: { givenName?: string; familyName?: string },
) {
  const nonce = rawNonce();
  const issued = t.apple.issue({ ...identity, nonce: hashed(nonce) });
  const res = await t
    .http()
    .post("/api/auth/apple")
    .send({ ...issued, nonce, fullName });
  return { res, issued };
}

describe("Sign in with Apple", () => {
  it("rejects a malformed request", async () => {
    await t.http().post("/api/auth/apple").send({}).expect(400);
    await t.http().post("/api/auth/apple").send({ identityToken: "x", nonce: "short" }).expect(400);
  });

  it("signs a new user in, takes their name from the first sign-in, and returns a bearer session", async () => {
    const { res } = await signInWithApple({}, { givenName: "Asha", familyName: "Rao" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ token: expect.any(String), expiresAt: expect.any(String) });
    const me = await t.http().get("/api/me").set(bearer(res.body.token)).expect(200);
    expect(me.body.name).toBe("Asha Rao");
  });

  it("signs a returning Apple user into the same account", async () => {
    const subject = `000${randomBytes(4).toString("hex")}.apple`;
    const first = await signInWithApple({ subject });
    const again = await signInWithApple({ subject, email: null });
    const a = await t.http().get("/api/me").set(bearer(first.res.body.token)).expect(200);
    const b = await t.http().get("/api/me").set(bearer(again.res.body.token)).expect(200);
    expect(b.body.id).toBe(a.body.id);
  });

  it("links Apple to an existing account with the same verified email", async () => {
    const email = `${randomBytes(6).toString("hex")}@example.test`;
    const existing = await t.http().post("/api/auth/dev").send({ email }).expect(200);
    const { res } = await signInWithApple({ email });
    const me = await t.http().get("/api/me").set(bearer(res.body.token)).expect(200);
    expect(me.body.id).toBe(existing.body.userId);
  });

  it("refuses a token for another sign-in (nonce), an unknown token and an unverified email", async () => {
    const issued = t.apple.issue({ nonce: hashed(rawNonce()) });
    await t
      .http()
      .post("/api/auth/apple")
      .send({ ...issued, nonce: rawNonce() })
      .expect(401);
    await t
      .http()
      .post("/api/auth/apple")
      .send({ identityToken: "forged", nonce: rawNonce() })
      .expect(401);
    const { res } = await signInWithApple({ emailVerified: false });
    expect(res.status).toBe(401);
  });

  it("revokes the Apple sign-in when the account is deleted", async () => {
    const { res, issued } = await signInWithApple();
    await t.http().delete("/api/account").set(bearer(res.body.token)).expect(204);
    expect(t.apple.revoked).toContain(t.apple.refreshFor(issued.authorizationCode));
    await t.http().get("/api/me").set(bearer(res.body.token)).expect(401);
  });

  it("never links Apple to an account pending deletion", async () => {
    const email = `${randomBytes(6).toString("hex")}@example.test`;
    const existing = await t.http().post("/api/auth/dev").send({ email }).expect(200);
    await t.http().delete("/api/account").set(bearer(existing.body.token)).expect(204);
    const { res } = await signInWithApple({ email });
    expect(res.status).toBe(401);
    expect(
      await t.prisma.authIdentity.count({
        where: { userId: existing.body.userId, provider: "APPLE" },
      }),
    ).toBe(0);
  });

  it("keeps the Apple sign-in when the deletion fails (Razorpay down)", async () => {
    const { res, issued } = await signInWithApple();
    const me = await t.http().get("/api/me").set(bearer(res.body.token)).expect(200);
    // An active website subscription that can't be stopped makes the deletion fail with 502.
    const { BillingService } = await import("../src/modules/billing/billing.service.js");
    const billing = t.app.get(BillingService);
    const original = billing.stopRenewalsForDeletion.bind(billing);
    billing.stopRenewalsForDeletion = async () => {
      const { AppError } = await import("../src/common/errors.js");
      throw new AppError(502, "Razorpay is down");
    };
    try {
      await t.http().delete("/api/account").set(bearer(res.body.token)).expect(502);
    } finally {
      billing.stopRenewalsForDeletion = original;
    }
    expect(t.apple.revoked).not.toContain(t.apple.refreshFor(issued.authorizationCode));
    expect(
      (await t.prisma.user.findUniqueOrThrow({ where: { id: me.body.id } })).deleteAfter,
    ).toBeNull();
  });
});

describe("Sign in with Apple on the website", () => {
  /** What the website does: Apple JS popup (hashed nonce) → POST /api/auth/apple/web → cookie. */
  async function webSignIn(identity: Partial<Omit<AppleIdentity, "nonce">> = {}) {
    const nonce = rawNonce();
    const issued = t.appleWeb.issue({ ...identity, nonce: hashed(nonce) });
    const browser = t.browser();
    const res = await browser.post("/api/auth/apple/web").send({ ...issued, nonce });
    return { res, browser, issued };
  }

  it("signs in with a session cookie", async () => {
    const { res, browser } = await webSignIn();
    expect(res.status).toBe(204);
    expect(String(res.headers["set-cookie"])).toMatch(/HttpOnly/i);
    await browser.get("/api/me").expect(200);
  });

  it("is the same account as the app's Apple sign-in (same Apple user id)", async () => {
    const subject = `000${randomBytes(4).toString("hex")}.apple`;
    const app = await signInWithApple({ subject });
    const { browser } = await webSignIn({ subject, email: null });
    const fromApp = await t.http().get("/api/me").set(bearer(app.res.body.token)).expect(200);
    const fromWeb = await browser.get("/api/me").expect(200);
    expect(fromWeb.body.id).toBe(fromApp.body.id);
  });

  it("refuses the app's token (other audience) and a wrong nonce", async () => {
    const nonce = rawNonce();
    const appToken = t.apple.issue({ nonce: hashed(nonce) });
    await t
      .http()
      .post("/api/auth/apple/web")
      .send({ ...appToken, nonce })
      .expect(401);
    const webToken = t.appleWeb.issue({ nonce: hashed(nonce) });
    await t
      .http()
      .post("/api/auth/apple/web")
      .send({ ...webToken, nonce: rawNonce() })
      .expect(401);
    await t.http().post("/api/auth/apple/web").send({}).expect(400);
  });

  it("revokes a website Apple sign-in with the website client when the account is deleted", async () => {
    const { browser, issued } = await webSignIn();
    await browser
      .delete("/api/account")
      .send({ reasons: [] })
      .expect((r) => expect(r.status).toBeLessThan(300));
    expect(t.appleWeb.revoked).toContain(t.appleWeb.refreshFor(issued.authorizationCode));
    expect(t.apple.revoked).not.toContain(t.appleWeb.refreshFor(issued.authorizationCode));
  });

  it("clears the session cookie when the account is deleted", async () => {
    const { browser } = await webSignIn();
    const res = await browser.delete("/api/account").send({ reasons: [] }).expect(204);
    expect(String(res.headers["set-cookie"])).toMatch(
      /fitlens_session=;.*Expires=Thu, 01 Jan 1970/i,
    );
    await browser.get("/api/me").expect(401);
  });
});
