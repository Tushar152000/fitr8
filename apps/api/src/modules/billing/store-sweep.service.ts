import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { runsHousekeeping } from "../../common/housekeeping.js";
import { InjectEnv, type Env } from "../../config/config.module.js";
import { StoreBillingService } from "./store-billing.service.js";

const INTERVAL_MS = 60 * 60_000;

/**
 * Hourly on worker processes (common/housekeeping.ts): re-reads store subscriptions that are due
 * or stale and applies Google's voided purchases, so Premium stays right even when a store
 * notification never arrives. A failure is logged and retried next hour.
 */
@Injectable()
export class StoreSweepService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(StoreSweepService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly store: StoreBillingService,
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

  async run() {
    try {
      const { checked, voided } = await this.store.sweep();
      if (checked || voided) this.logger.log(`Store sweep: ${checked} re-read, ${voided} voided`);
    } catch (err) {
      this.logger.error({ err }, "Store sweep failed; will retry");
    }
  }
}
