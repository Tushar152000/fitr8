import { Body, Controller, Delete, Get, Headers, HttpCode, Post, Req } from "@nestjs/common";
import type { Request } from "express";
import {
  StorePurchaseSchema,
  TestPurchaseSchema,
  WebSubscribeSchema,
  WebVerifySchema,
  type BillingDto,
  type StoreConfigDto,
  type StorePurchaseDto,
  type StorePurchaseInput,
  type TestPurchaseInput,
  type WebOfferDto,
  type WebSubscribeDto,
  type WebSubscribeInput,
  type WebVerifyInput,
} from "@fitr8/contracts";
import { WEB_PRICES_PAISE, WEB_TRIAL_DAYS, webPrice } from "@fitr8/domain/billing";
import { Public, UserId } from "../../common/auth/decorators.js";
import { StrictRateLimit } from "../../common/http/rate-limit.js";
import { ZodBody } from "../../common/http/zod.js";
import { BillingService } from "./billing.service.js";
import { StoreNotificationsService } from "./store-notifications.service.js";
import { StoreBillingService } from "./store-billing.service.js";
import { WebBillingService } from "./web-billing.service.js";

/** Thin HTTP adapter for FITR8 Premium. */
@Controller("billing")
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly web: WebBillingService,
    private readonly store: StoreBillingService,
    private readonly notifications: StoreNotificationsService,
  ) {}

  /** The caller's plan, renewal and today's limits. */
  @Get()
  get(@UserId() userId: string): Promise<BillingDto> {
    return this.billing.billing(userId);
  }

  /** The app calls this right after a purchase or "Restore purchases". */
  @Post("refresh")
  @HttpCode(200)
  refresh(@UserId() userId: string): Promise<BillingDto> {
    return this.billing.refresh(userId);
  }

  /** One-tap Premium, no money, while store billing isn't connected (404 after). */
  @Post("test-purchase")
  @HttpCode(200)
  testPurchase(
    @UserId() userId: string,
    @ZodBody(TestPurchaseSchema) input: TestPurchaseInput,
  ): Promise<BillingDto> {
    return this.billing.testPurchase(userId, input);
  }

  /** End a test purchase: back to Free (for trying the free plan again). */
  @Delete("test-purchase")
  @HttpCode(200)
  endTestPurchase(@UserId() userId: string): Promise<BillingDto> {
    return this.billing.endTestPurchase(userId);
  }

  // ── In-app Premium (App Store / Google Play, docs/PREMIUM.md) ──

  /** Before selling: which stores the API can check, and this account's purchase token. */
  @Get("store")
  storeConfig(@UserId() userId: string): Promise<StoreConfigDto> {
    return this.store.config(userId);
  }

  /**
   * A purchase the app made or restored: verified with the store, then Premium. Idempotent. 422 not
   * a genuine purchase, 409 owned by another account, 503 the store can't be reached (retry).
   */
  @Post("store/purchase")
  @HttpCode(200)
  async storePurchase(
    @UserId() userId: string,
    @ZodBody(StorePurchaseSchema) input: StorePurchaseInput,
  ): Promise<StorePurchaseDto> {
    const status = await this.store.submit(userId, input);
    return { status, billing: await this.billing.billing(userId, { sync: false }) };
  }

  /**
   * App Store Server Notifications V2 → us. Public: the body is Apple-signed (checked to Apple's
   * root). 200 once handled or a duplicate; 5xx makes Apple retry.
   */
  @Public()
  @Post("apple")
  @HttpCode(200)
  appleNotification(@Body() body: unknown) {
    return this.notifications.apple(body);
  }

  /**
   * Google Play real-time developer notifications (Pub/Sub push) → us. Public: authenticated by
   * Google's signed token for our push subscription. 2xx acknowledges; anything else is redelivered.
   */
  @Public()
  @Post("google")
  @HttpCode(200)
  googleNotification(
    @Headers("authorization") authorization: string | undefined,
    @Body() body: unknown,
  ) {
    return this.notifications.google(authorization, body);
  }

  // ── Website Premium (Razorpay; signed-in website users, docs/PREMIUM.md) ──

  /** The website's Premium page: prices for this user (team ₹1), trial, their Premium, payments. */
  @Get("web")
  async webOffer(@UserId() userId: string): Promise<WebOfferDto> {
    const billing = await this.billing.billing(userId);
    const team = await this.web.isTeam(userId);
    const trialEligible = await this.web.trialEligible(userId, team);
    const periods = Object.keys(WEB_PRICES_PAISE) as (keyof typeof WEB_PRICES_PAISE)[];
    return {
      enabled: this.web.enabled,
      keyId: this.web.enabled ? this.web.keyId : null,
      plans: periods.map((period) => ({
        period,
        amountPaise: webPrice(period, team),
        trialDays: trialEligible ? WEB_TRIAL_DAYS : 0,
      })),
      team,
      trialEligible,
      billing,
      cancellable: await this.web.cancellable(userId),
      payments: await this.web.payments(userId),
    };
  }

  /** Start Razorpay Checkout for a plan: creates the subscription (price set here, not by the page). */
  @Post("web/subscribe")
  @StrictRateLimit()
  subscribe(
    @UserId() userId: string,
    @ZodBody(WebSubscribeSchema) { period }: WebSubscribeInput,
  ): Promise<WebSubscribeDto> {
    return this.web.subscribe(userId, period);
  }

  /** Checkout's success handler: signature checked, Razorpay re-read, Premium on. */
  @Post("web/verify")
  @HttpCode(200)
  @StrictRateLimit()
  async verify(
    @UserId() userId: string,
    @ZodBody(WebVerifySchema) input: WebVerifyInput,
  ): Promise<BillingDto> {
    await this.web.verify(userId, input);
    return this.billing.billing(userId, { sync: false });
  }

  /** Stop renewing: Premium stays until the paid period (or the trial) ends. */
  @Post("web/cancel")
  @HttpCode(200)
  async cancel(@UserId() userId: string): Promise<BillingDto> {
    await this.web.cancel(userId);
    return this.billing.billing(userId, { sync: false });
  }

  /**
   * Razorpay → us. Public (no session), authenticated by X-Razorpay-Signature over the raw body.
   * 200 once handled (or already handled), so Razorpay stops retrying; 5xx makes it retry.
   */
  @Public()
  @Post("razorpay")
  @HttpCode(200)
  razorpayWebhook(
    @Req() req: Request & { rawBody?: Buffer },
    @Headers("x-razorpay-signature") signature: string | undefined,
    @Headers("x-razorpay-event-id") eventId: string | undefined,
  ) {
    return this.web.handleWebhook(req.rawBody, signature, eventId);
  }
}
