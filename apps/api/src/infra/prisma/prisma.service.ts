import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from "@nestjs/common";
import { PrismaClient, prismaOptions, type Prisma } from "@fitr8/db";
import { InjectEnv, type Env } from "../../config/config.module.js";

/**
 * The one database client per process. Services inject this; nothing else creates clients.
 * Extending PrismaClient keeps the full typed API (`this.prisma.mealLog.findMany(...)`).
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly warm: number;

  constructor(@InjectEnv() env: Env) {
    super(prismaOptions({ connectionString: env.DATABASE_URL, max: env.DATABASE_POOL_MAX }));
    this.warm = env.APP_ENV === "production" ? env.DATABASE_POOL_MAX : 0;
  }

  /**
   * Deployed: open the whole pool at boot, so the first app opens after a cold start don't each
   * pay a new database connection. Never blocks or fails startup.
   */
  onApplicationBootstrap() {
    if (!this.warm) return;
    void Promise.all(Array.from({ length: this.warm }, () => this.$queryRaw`SELECT 1`)).catch(
      (err: Error) => new Logger(PrismaService.name).warn(`pool warm-up failed: ${err.message}`),
    );
  }

  /**
   * Runs `fn` in a transaction that first takes a Postgres advisory lock on `key`, so every caller
   * with the same key (e.g. `reminders:<userId>`) runs one at a time: a count-then-insert inside
   * can't be raced past its cap by parallel requests. The lock is released at commit/rollback.
   */
  serialized<T>(key: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
        return fn(tx);
      },
      // Waiting for the lock holder (or a pool connection) is short work: allow a few seconds.
      { maxWait: 10_000, timeout: 15_000 },
    );
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
