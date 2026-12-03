import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { InjectEnv, type Env } from "../../config/config.module.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { UsersService } from "./users.service.js";
import { runsHousekeeping } from "../../common/housekeeping.js";

const INTERVAL_MS = 60 * 60_000;
/** Accounts erased per sweep; the rest wait for the next hour. */
const BATCH = 50;

/**
 * Erases accounts whose 30 days are up (2026-12-01: deletion is a 30-day close, then gone for good).
 * Hourly on worker processes (APP_ROLE=worker|all, or the API when there is no worker: common/housekeeping.ts), like the photo purge: finds users with
 * `deleteAfter` in the past and calls `UsersService.purgeAccount` for each. Idempotent; a failure
 * is logged and the account is tried again next hour.
 */
@Injectable()
export class AccountPurgeService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(AccountPurgeService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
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

  /** One sweep: erases every account due by `now`. */
  async run(now = new Date()): Promise<{ erased: number; failed: number }> {
    const due = await this.prisma.user.findMany({
      where: { deleteAfter: { lte: now } },
      orderBy: { deleteAfter: "asc" },
      take: BATCH,
      select: { id: true },
    });
    let erased = 0;
    let failed = 0;
    for (const { id } of due) {
      try {
        if (await this.users.purgeAccount(id, now)) erased++;
      } catch (err) {
        failed++;
        this.logger.error({ err }, `Erasing deleted account ${id} failed; will retry`);
      }
    }
    if (erased) this.logger.log(`Erased ${erased} accounts past their 30 days`);
    return { erased, failed };
  }
}
