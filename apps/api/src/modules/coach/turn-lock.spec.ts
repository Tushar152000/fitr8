import { afterEach, describe, expect, it, vi } from "vitest";
import { TurnLock } from "./turn-lock.js";

describe("TurnLock (in-process)", () => {
  afterEach(() => vi.useRealTimers());

  it("allows one turn per conversation until released", async () => {
    const lock = new TurnLock(null);
    const release = await lock.acquire("c1");
    expect(release).toBeTypeOf("function");
    expect(await lock.acquire("c1")).toBeNull();
    expect(await lock.acquire("c2")).not.toBeNull();
    await release!();
    expect(await lock.acquire("c1")).not.toBeNull();
  });

  it("keeps a long turn's lock alive past the TTL", async () => {
    vi.useFakeTimers();
    const lock = new TurnLock(null);
    const release = await lock.acquire("c1");
    vi.advanceTimersByTime(10 * 60 * 1000); // a 10-minute turn, still running
    expect(await lock.acquire("c1")).toBeNull();
    await release!();
    expect(await lock.acquire("c1")).not.toBeNull();
  });

  it("a stale release never frees another turn's lock", async () => {
    vi.useFakeTimers();
    const lock = new TurnLock(null);
    const stale = await lock.acquire("c1");
    // The holder crashed without releasing (its refresh timer gone with it): simulate by expiry.
    (lock as unknown as { local: Map<string, { until: number }> }).local.get(
      "coach:turn:c1",
    )!.until = Date.now() - 1;
    const fresh = await lock.acquire("c1");
    expect(fresh).not.toBeNull();
    await stale!();
    expect(await lock.acquire("c1")).toBeNull(); // the fresh turn still holds it
    await fresh!();
  });
});
