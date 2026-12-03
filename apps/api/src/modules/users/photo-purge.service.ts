import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { InjectEnv, type Env } from "../../config/config.module.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { StorageService } from "../../infra/storage/storage.service.js";
import { runsHousekeeping } from "../../common/housekeeping.js";

const INTERVAL_MS = 60 * 60_000;
/** Rows retried per sweep; the rest wait for the next hour. */
const BATCH = 100;
/** From this many failed attempts on, each failure is logged as an error (alert on it). */
export const PHOTO_PURGE_ALERT_ATTEMPTS = 3;

/**
 * Makes sure a deleted account's photos really leave storage. `UsersService.deleteAccount` writes a
 * `photo_purges` row in the same transaction that deletes the user, then calls `purge`: the row is
 * removed only once storage confirms every object under the user's prefixes is gone. A failure
 * keeps the row (attempts + last error), and the hourly sweep on worker processes
 * (APP_ROLE=worker|all, or the API when there is no worker: common/housekeeping.ts) tries again until it succeeds. Idempotent: deleting an empty prefix is a
 * no-op, so overlapping sweeps are harmless.
 */
@Injectable()
export class PhotoPurgeService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(PhotoPurgeService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    @InjectEnv() private readonly env: Env,
  ) {}

  onApplicationBootstrap() {
    if (!runsHousekeeping(this.env)) return;
    this.timer = setInterval(() => void this.run(), INTERVAL_MS);
    this.timer.unref();
    void this.run();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  /** One attempt for one deleted user. True when their photos are confirmed gone. */
  async purge(userId: string): Promise<boolean> {
    try {
      const removed = await this.storage.deleteUserPhotos(userId);
      await this.prisma.photoPurge.deleteMany({ where: { userId } });
      if (removed) this.logger.log(`Removed ${removed} photos of deleted user ${userId}`);
      return true;
    } catch (err) {
      const message = (err instanceof Error ? err.message : String(err)).slice(0, 500);
      const row = await this.prisma.photoPurge
        .update({
          where: { userId },
          data: { attempts: { increment: 1 }, lastError: message },
          select: { attempts: true },
        })
        .catch(() => null);
      const attempts = row?.attempts ?? 1;
      const line = `Photos of deleted user ${userId} not removed (attempt ${attempts}, will retry): ${message}`;
      if (attempts >= PHOTO_PURGE_ALERT_ATTEMPTS) this.logger.error(line);
      else this.logger.warn(line);
      return false;
    }
  }

  /** The hourly sweep: retries the oldest pending purges. */
  async run(): Promise<{ purged: number; pending: number } | null> {
    try {
      const rows = await this.prisma.photoPurge.findMany({
        orderBy: { createdAt: "asc" },
        take: BATCH,
        select: { userId: true },
      });
      let purged = 0;
      for (const { userId } of rows) if (await this.purge(userId)) purged++;
      const pending = await this.prisma.photoPurge.count();
      if (rows.length) this.logger.log(`Photo purge: ${purged} done, ${pending} still pending`);
      return { purged, pending };
    } catch (err) {
      this.logger.warn(`Photo purge failed: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }
}
