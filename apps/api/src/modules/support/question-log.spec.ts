import { describe, expect, it } from "vitest";
import { QUESTION_MAX, sanitizeQuestion } from "./question-log.js";

describe("sanitizeQuestion", () => {
  it("keeps an ordinary question and builds a key that ignores case and punctuation", () => {
    const a = sanitizeQuestion("Does it work with my Fitbit?");
    const b = sanitizeQuestion("  does it work with my fitbit  ");
    expect(a).toEqual({
      question: "Does it work with my Fitbit?",
      key: "does it work with my fitbit",
    });
    expect(b!.key).toBe(a!.key);
  });

  it("removes emails, web addresses and phone numbers", () => {
    expect(sanitizeQuestion("mail me at asha@example.com about refunds")!.question).toBe(
      "mail me at about refunds",
    );
    expect(sanitizeQuestion("see https://example.com/x?id=1 for my issue")!.question).toBe(
      "see for my issue",
    );
    expect(sanitizeQuestion("call +91 98765 43210 about my plan")!.question).toBe(
      "call about my plan",
    );
    expect(sanitizeQuestion("my number is 9876543210, why no reminders?")!.question).toBe(
      "my number is , why no reminders?",
    );
  });

  it("keeps short numbers that are not phone-like", () => {
    expect(sanitizeQuestion("can I log 3 meals a day on plan 2?")!.question).toBe(
      "can I log 3 meals a day on plan 2?",
    );
  });

  it("returns null for nothing useful: too short, no letters, or only personal details", () => {
    expect(sanitizeQuestion("hi")).toBeNull();
    expect(sanitizeQuestion("12345")).toBeNull();
    expect(sanitizeQuestion("???!!!")).toBeNull();
    expect(sanitizeQuestion("asha@example.com")).toBeNull();
  });

  it("keeps Hindi words whole in the key and cuts to the length limit", () => {
    expect(sanitizeQuestion("क्या यह मुफ्त है?")).toEqual({
      question: "क्या यह मुफ्त है?",
      key: "क्या यह मुफ्त है",
    });
    expect(sanitizeQuestion("a".repeat(500))!.question).toHaveLength(QUESTION_MAX);
  });
});
