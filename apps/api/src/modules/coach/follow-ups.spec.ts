import { describe, expect, it } from "vitest";
import { FollowUpStream, splitFollowUps } from "./follow-ups.js";

describe("splitFollowUps", () => {
  it("separates the block from the reply", () => {
    const reply =
      "Have 2 eggs and a katori of dal.\n\n<follow_ups>\nWhat about a veg option?\n- How much protein is that?\n</follow_ups>";
    expect(splitFollowUps(reply)).toEqual({
      text: "Have 2 eggs and a katori of dal.",
      suggestions: ["What about a veg option?", "How much protein is that?"],
    });
  });

  it("leaves replies without a block alone", () => {
    expect(splitFollowUps("Noted.")).toEqual({ text: "Noted.", suggestions: [] });
  });

  it("keeps at most three, drops duplicates, overlong and empty lines, and handles a missing close tag", () => {
    const long = "x".repeat(120);
    const reply = `Hi<follow_ups>\n1. One?\n\n2) one?\n${long}\n• Two?\n"Three?"\nFour?`;
    expect(splitFollowUps(reply)).toEqual({ text: "Hi", suggestions: ["One?", "Two?", "Three?"] });
  });
});

describe("FollowUpStream", () => {
  const run = (deltas: string[]) => {
    const stream = new FollowUpStream();
    const shown = deltas.map((d) => stream.push(d)).join("") + stream.flush();
    return shown;
  };

  it("hides the block even when the marker is split across deltas", () => {
    expect(run(["Drink 500 ml", " now.\n\n<fol", "low_ups>\nWhy?\n</follow_ups>"])).toBe(
      "Drink 500 ml now.",
    );
  });

  it("releases held text that wasn't the marker", () => {
    expect(run(["a <b", "> tag and a <f", "oo"])).toBe("a <b> tag and a <foo");
    expect(run(["ends with <fol"])).toBe("ends with <fol");
  });

  it("starts fresh for each model turn", () => {
    const stream = new FollowUpStream();
    stream.push("first <follow_ups>\nx");
    stream.flush();
    expect(stream.push("second")).toBe("second");
  });
});
