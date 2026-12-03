import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { InjectRedis, type RedisClient } from "../../infra/redis/redis.module.js";

const TTL_MS = 3 * 60 * 1000;
/** While a turn runs its lock is extended this often, so a long turn never outlives its TTL. */
const REFRESH_MS = TTL_MS / 3;

/** Extend the lock only while we still own it (atomic compare-and-pexpire). */
const EXTEND_IF_OWNER = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("pexpire", KEYS[1], ARGV[2]) else return 0 end`;
/** Delete the lock only while we still own it (atomic compare-and-delete). */
const DELETE_IF_OWNER = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;

/**
 * One reply at a time per conversation. Two concurrent turns would interleave writes and break the
 * append-only transcript. Redis makes it hold across API instances; without Redis it is per process.
 * The TTL frees a lock whose holder crashed; a live holder keeps extending it until it releases.
 */
@Injectable()
export class TurnLock {
  private readonly local = new Map<string, { owner: string; until: number }>();

  constructor(@InjectRedis() private readonly redis: RedisClient) {}

  /** Returns a release function, or null if a turn is already running. */
  async acquire(conversationId: string): Promise<(() => Promise<void>) | null> {
    const key = `coach:turn:${conversationId}`;
    const owner = randomUUID();
    const redis = this.redis;
    if (redis) {
      const ok = await redis.set(key, owner, "PX", TTL_MS, "NX");
      if (!ok) return null;
      const timer = setInterval(() => {
        redis.eval(EXTEND_IF_OWNER, 1, key, owner, String(TTL_MS)).catch(() => undefined);
      }, REFRESH_MS);
      timer.unref();
      return async () => {
        clearInterval(timer);
        // Only delete our own lock (it may have expired and been taken by another turn).
        await redis.eval(DELETE_IF_OWNER, 1, key, owner);
      };
    }
    const held = this.local.get(key);
    if (held && held.until > Date.now()) return null;
    this.local.set(key, { owner, until: Date.now() + TTL_MS });
    const timer = setInterval(() => {
      const current = this.local.get(key);
      if (current?.owner === owner) current.until = Date.now() + TTL_MS;
    }, REFRESH_MS);
    timer.unref();
    return async () => {
      clearInterval(timer);
      if (this.local.get(key)?.owner === owner) this.local.delete(key);
    };
  }
}
