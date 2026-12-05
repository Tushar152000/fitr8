import { Injectable, Logger } from "@nestjs/common";
import { z } from "zod";
import { Prisma } from "@fitr8/db";
import { AppError } from "../../common/errors.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { InjectAppleStore, StoreError, type AppleStoreApi } from "./apple-store.js";
import { InjectGooglePlay, type GooglePlayApi } from "./google-play.js";
import { InjectPubSubPush, type PubSubPushVerifier } from "./pubsub-push.js";
import { StoreBillingService } from "./store-billing.service.js";

const AppleBody = z.object({ signedPayload: z.string().min(32).max(64_000) });

const PushBody = z.object({
  message: z.object({
    data: z.string().max(64_000).optional(),
    messageId: z.string().min(1).max(256).optional(),
    message_id: z.string().min(1).max(256).optional(),
  }),
  subscription: z.string().max(512).optional(),
});

/** The decoded `message.data` of a Google Play real-time developer notification. */
const DeveloperNotification = z.object({
  packageName: z.string(),
  subscriptionNotification: z
    .object({ notificationType: z.number().int(), purchaseToken: z.string().min(1).max(4096) })
    .optional(),
  voidedPurchaseNotification: z
    .object({
      purchaseToken: z.string().min(1).max(4096),
      orderId: z.string().min(1).max(256),
      productType: z.number().int().optional(),
    })
    .optional(),
  testNotification: z.object({}).passthrough().optional(),
});

const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/**
 * The stores' server-to-server notifications (docs/PREMIUM.md). Both are only a nudge: the
 * subscription is then re-read from the store's API (StoreBillingService), so duplicates, retries
 * and out-of-order deliveries are harmless. Each delivery id is recorded in billing_events after it
 * was handled, so a repeat is acknowledged without another store call. A store that can't be
 * reached answers 503, so the store delivers again later.
 */
@Injectable()
export class StoreNotificationsService {
  private readonly logger = new Logger(StoreNotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly store: StoreBillingService,
    @InjectAppleStore() private readonly appleStore: AppleStoreApi,
    @InjectGooglePlay() private readonly play: GooglePlayApi,
    @InjectPubSubPush() private readonly push: PubSubPushVerifier,
  ) {}

  private async seen(id: string) {
    return Boolean(
      await this.prisma.billingEvent.findUnique({ where: { id }, select: { id: true } }),
    );
  }

  private async record(id: string, type: string, userId: string | null) {
    await this.prisma.billingEvent.create({ data: { id, type, userId } }).catch((err) => {
      if (!isUniqueViolation(err)) throw err;
    });
  }

  /** POST /billing/apple: App Store Server Notifications V2. */
  async apple(body: unknown): Promise<{ ok: true }> {
    if (!this.appleStore.enabled)
      throw new AppError(503, "App Store notifications aren't configured");
    const parsed = AppleBody.safeParse(body);
    if (!parsed.success) throw new AppError(400, "Invalid notification");

    let n;
    try {
      n = await this.appleStore.verifyNotification(parsed.data.signedPayload);
    } catch (err) {
      if (err instanceof StoreError && err.kind === "unavailable") {
        throw new AppError(503, "Couldn't verify the notification right now");
      }
      this.logger.warn(`Rejected App Store notification: ${String(err)}`);
      throw new AppError(401, "Unauthorized");
    }

    const id = `apple:${n.notificationUUID}`;
    if (n.notificationUUID && (await this.seen(id))) return { ok: true };

    let userId: string | null = null;
    if (n.originalTransactionId && n.notificationType !== "TEST") {
      try {
        const result = await this.store.syncApple(n.originalTransactionId, n.environment, {
          accountToken: n.appAccountToken,
        });
        userId = result?.row.userId ?? null;
      } catch (err) {
        if (err instanceof StoreError) {
          this.logger.warn(`App Store notification ${n.notificationType}: ${err.message}`);
          throw new AppError(503, "Couldn't read the subscription from the App Store right now");
        }
        throw err;
      }
    }
    this.logger.log(
      `App Store ${n.notificationType}${n.subtype ? `/${n.subtype}` : ""} (${n.environment})`,
    );
    if (n.notificationUUID) {
      await this.record(id, [n.notificationType, n.subtype].filter(Boolean).join("/"), userId);
    }
    return { ok: true };
  }

  /** POST /billing/google: Google Play real-time developer notifications by Pub/Sub push. */
  async google(authorization: string | undefined, body: unknown): Promise<{ ok: true }> {
    if (!this.push.enabled) throw new AppError(503, "Google Play notifications aren't configured");
    if (!(await this.push.verify(authorization))) throw new AppError(401, "Unauthorized");

    const parsed = PushBody.safeParse(body);
    // A malformed push will never parse: acknowledge it so Pub/Sub stops redelivering.
    if (!parsed.success) return { ok: true };
    const messageId = parsed.data.message.messageId ?? parsed.data.message.message_id;
    let note: z.infer<typeof DeveloperNotification>;
    try {
      const json = JSON.parse(
        Buffer.from(parsed.data.message.data ?? "", "base64").toString("utf8"),
      ) as unknown;
      note = DeveloperNotification.parse(json);
    } catch {
      this.logger.warn("Ignored an unreadable Google Play notification");
      return { ok: true };
    }
    if (note.packageName !== this.play.packageName) {
      this.logger.warn(`Ignored a Google Play notification for ${note.packageName}`);
      return { ok: true };
    }

    const id = `google:${messageId ?? ""}`;
    if (messageId && (await this.seen(id))) return { ok: true };
    if (note.testNotification) {
      this.logger.log("Google Play test notification");
      if (messageId) await this.record(id, "TEST", null);
      return { ok: true };
    }
    if (!this.play.enabled) throw new AppError(503, "Google Play purchases aren't configured");

    let type = "OTHER";
    let userId: string | null = null;
    try {
      if (note.subscriptionNotification) {
        type = `SUBSCRIPTION_${note.subscriptionNotification.notificationType}`;
        const result = await this.store.syncGoogle(note.subscriptionNotification.purchaseToken);
        userId = result?.row.userId ?? null;
      } else if (note.voidedPurchaseNotification) {
        type = "VOIDED";
        // productType 1 = subscription; 2 = one-time product (we sell none).
        if ((note.voidedPurchaseNotification.productType ?? 1) === 1) {
          const v = note.voidedPurchaseNotification;
          await this.store.applyVoided(v.purchaseToken, v.orderId);
        }
      }
    } catch (err) {
      if (err instanceof StoreError) {
        this.logger.warn(`Google Play notification ${type}: ${err.message}`);
        throw new AppError(503, "Couldn't read the subscription from Google Play right now");
      }
      throw err;
    }
    this.logger.log(`Google Play ${type}`);
    if (messageId) await this.record(id, type, userId);
    return { ok: true };
  }
}
