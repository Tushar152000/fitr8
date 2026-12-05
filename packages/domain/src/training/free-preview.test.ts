import { describe, expect, it } from "vitest";
import { FREE_PREVIEW_EXERCISES, previewExercises } from "./free-preview.js";

describe("previewExercises", () => {
  const list = ["a", "b", "c", "d", "e"];

  it("shows the first FREE_PREVIEW_EXERCISES and counts the rest", () => {
    const r = previewExercises(list);
    expect(r.shown).toEqual(list.slice(0, FREE_PREVIEW_EXERCISES));
    expect(r.locked).toBe(list.length - FREE_PREVIEW_EXERCISES);
  });

  it("locks nothing when the list is short", () => {
    expect(previewExercises(["a"])).toEqual({ shown: ["a"], locked: 0 });
    expect(previewExercises([])).toEqual({ shown: [], locked: 0 });
  });

  it("keeps a missing list missing", () => {
    expect(previewExercises(null)).toEqual({ shown: null, locked: 0 });
  });

  it("does not mutate the input", () => {
    const input = ["a", "b", "c"];
    previewExercises(input).shown!.push("x");
    expect(input).toEqual(["a", "b", "c"]);
  });
});
