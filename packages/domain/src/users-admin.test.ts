import { describe, expect, it } from "vitest";
import { dailyCounts, usersAdminCan } from "./users-admin.js";

describe("usersAdminCan", () => {
  it("lets only admins read", () => {
    expect(usersAdminCan("ADMIN", "read")).toBe(true);
    expect(usersAdminCan("EDITOR", "read")).toBe(false);
    expect(usersAdminCan("AUTHOR", "read")).toBe(false);
  });
});

describe("dailyCounts", () => {
  const now = new Date("2026-11-28T10:00:00Z");

  it("returns every day oldest first, with zeros", () => {
    const out = dailyCounts([], 3, now);
    expect(out).toEqual([
      { date: "2026-11-26", count: 0 },
      { date: "2026-11-27", count: 0 },
      { date: "2026-11-28", count: 0 },
    ]);
  });

  it("buckets by UTC day and ignores dates out of range", () => {
    const out = dailyCounts(
      [
        new Date("2026-11-28T00:00:00Z"),
        new Date("2026-11-28T23:59:59Z"),
        new Date("2026-11-27T12:00:00Z"),
        new Date("2026-11-20T12:00:00Z"),
        new Date("2026-11-29T00:00:00Z"),
      ],
      3,
      now,
    );
    expect(out.map((d) => d.count)).toEqual([0, 1, 2]);
  });
});
