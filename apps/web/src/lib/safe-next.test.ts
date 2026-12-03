import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("keeps same-site paths", () => {
    expect(safeNext("/premium")).toBe("/premium");
    expect(safeNext("/blog/a?x=1#top")).toBe("/blog/a?x=1#top");
  });

  it("refuses other hosts, however they are spelled", () => {
    for (const bad of [
      "//evil.com",
      "/\\evil.com",
      "/\t/evil.com",
      "/\n/evil.com",
      "/\r/evil.com",
      "https://evil.com",
      "evil.com",
      "",
      null,
      5,
    ]) {
      expect(safeNext(bad)).toBe("/home");
    }
  });

  it("refuses /login itself (a redirect loop)", () => {
    expect(safeNext("/login?next=/login")).toBe("/home");
  });

  it("uses the given fallback", () => {
    expect(safeNext("//x", "/")).toBe("/");
  });
});
