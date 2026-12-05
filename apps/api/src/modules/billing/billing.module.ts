import { Global, Module } from "@nestjs/common";
import { ENV, isDeployed, type Env } from "../../config/config.module.js";
import { APPLE_STORE, AppleStoreClient } from "./apple-store.js";
import { BillingController } from "./billing.controller.js";
import { BillingService } from "./billing.service.js";
import { GOOGLE_PLAY, GooglePlayClient } from "./google-play.js";
import { GooglePubSubPushVerifier, PUBSUB_PUSH } from "./pubsub-push.js";
import { RAZORPAY, RazorpayClient } from "./razorpay.js";
import { StoreBillingService } from "./store-billing.service.js";
import { StoreNotificationsService } from "./store-notifications.service.js";
import { StoreSweepService } from "./store-sweep.service.js";
import { WebBillingService } from "./web-billing.service.js";

/**
 * FITR8 Premium (docs/PREMIUM.md). Owns entitlements, billing_events, the store subscriptions
 * (App Store, Google Play) and the website's Razorpay tables. Global: quotas in meals, coach and
 * foods, and /api/me, read the plan through BillingService.
 */
@Global()
@Module({
  controllers: [BillingController],
  providers: [
    BillingService,
    WebBillingService,
    StoreBillingService,
    StoreNotificationsService,
    StoreSweepService,
    {
      provide: RAZORPAY,
      inject: [ENV],
      useFactory: (env: Env) =>
        new RazorpayClient({ keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET }),
    },
    {
      provide: APPLE_STORE,
      inject: [ENV],
      useFactory: (env: Env) =>
        new AppleStoreClient({
          bundleId: env.APPLE_BUNDLE_ID,
          appAppleId: env.APPLE_APP_APPLE_ID,
          keyId: env.APPLE_IAP_KEY_ID,
          issuerId: env.APPLE_IAP_ISSUER_ID,
          privateKey: env.APPLE_IAP_PRIVATE_KEY,
          onlineChecks: isDeployed(env),
        }),
    },
    {
      provide: GOOGLE_PLAY,
      inject: [ENV],
      useFactory: (env: Env) =>
        new GooglePlayClient({
          packageName: env.GOOGLE_PLAY_PACKAGE,
          credentials: env.GOOGLE_PLAY_CREDENTIALS,
        }),
    },
    {
      provide: PUBSUB_PUSH,
      inject: [ENV],
      useFactory: (env: Env) =>
        new GooglePubSubPushVerifier({
          audience: env.GOOGLE_RTDN_AUDIENCE,
          serviceAccount: env.GOOGLE_RTDN_SERVICE_ACCOUNT,
        }),
    },
  ],
  exports: [BillingService, WebBillingService, StoreBillingService],
})
export class BillingModule {}
