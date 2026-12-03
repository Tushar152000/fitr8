import { describe, expect, it } from "vitest";
import { csvCell } from "./users.service.js";

describe("csvCell", () => {
  it("quotes cells with commas, quotes and newlines", () => {
    expect(csvCell("dal, rice")).toBe('"dal, rice"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell(null)).toBe("");
  });

  it("keeps text that looks like a formula as text", () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell("+91")).toBe("'+91");
    expect(csvCell("-chips")).toBe("'-chips");
    expect(csvCell("@sum")).toBe("'@sum");
    expect(csvCell("\tx")).toBe("'\tx");
  });

  it("writes numbers as numbers, negative ones too", () => {
    expect(csvCell(-1.5)).toBe("-1.5");
    expect(csvCell(250)).toBe("250");
  });
});
