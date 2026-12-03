import { describe, expect, it } from "vitest";
import { validateContact } from "./contact";

const ok = { name: "Asha", email: "asha@example.com", message: "How do I change my goal?" };

describe("validateContact", () => {
  it("passes a complete message", () => {
    expect(validateContact(ok)).toEqual({});
  });

  it("flags a blank name, a bad email and a too-short message with the schema's wording", () => {
    expect(validateContact({ name: "  ", email: "asha@", message: "hi" })).toEqual({
      name: "Tell us your name.",
      email: "Enter an email we can reply to.",
      message: "Write a little more so we can help.",
    });
  });

  it("asks for a shorter message past the limit", () => {
    expect(validateContact({ ...ok, message: "x".repeat(2001) }).message).toBe(
      "That’s a bit long; please shorten it.",
    );
  });
});

describe("validateContact matches ContactMessageSchema (what the API enforces)", () => {
  const samples = [
    ok,
    { name: "", email: "", message: "" },
    { name: "A\nB", email: "a@b.co", message: "Ten chars!!" },
    { name: "x".repeat(101), email: "a@b", message: "short" },
    { name: "Ravi", email: "ravi@mail.example.in", message: " ".repeat(20) + "hi" },
    { name: "Ravi", email: `${"a".repeat(250)}@b.co`, message: "x".repeat(2000) },
    { name: "Ravi", email: "first.last+tag@sub.domain.org", message: "y".repeat(2001) },
    { name: "Ravi", email: "bad@@mail.com", message: "A proper message here" },
  ];
  it.each(samples)("agrees on %j", async (f) => {
    const { ContactMessageSchema } = await import("@fitr8/contracts");
    const parsed = ContactMessageSchema.safeParse(f);
    const errors = validateContact(f);
    expect(Object.keys(errors).length === 0).toBe(parsed.success);
    if (!parsed.success) {
      const fields = new Set(parsed.error.issues.map((i) => String(i.path[0])));
      expect(new Set(Object.keys(errors))).toEqual(fields);
    }
  });
});
