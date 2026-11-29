import { describe, expect, it } from "vitest";
import { supportCan } from "./support.js";

describe("supportCan", () => {
  it("lets admins and editors read and manage unanswered questions, not authors", () => {
    for (const action of ["read", "manage"] as const) {
      expect(supportCan("ADMIN", action)).toBe(true);
      expect(supportCan("EDITOR", action)).toBe(true);
      expect(supportCan("AUTHOR", action)).toBe(false);
    }
  });
});
