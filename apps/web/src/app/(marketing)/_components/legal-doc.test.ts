import {
  inAppLegalDoc,
  LEGAL_DOC_IDS,
  LEGAL_DOCS,
  legalInline,
  legalUrl,
  type LegalBlock,
} from "@fitr8/contracts";
import { describe, expect, it } from "vitest";

const texts = (b: LegalBlock): string[] =>
  typeof b === "string" ? [b] : "h" in b ? [b.h] : "note" in b ? [b.note] : b.list;

const allText = (id: (typeof LEGAL_DOC_IDS)[number]) => {
  const d = LEGAL_DOCS[id];
  return [
    d.intro,
    ...d.summary,
    ...d.sections.flatMap((s) => [s.title, ...s.blocks.flatMap(texts)]),
  ];
};

describe("legalInline", () => {
  it("splits links and bold from plain text", () => {
    expect(legalInline("See **this** and [Terms](/terms), or [mail](mailto:a@b.co).")).toEqual([
      { text: "See " },
      { text: "this", bold: true },
      { text: " and " },
      { text: "Terms", href: "/terms" },
      { text: ", or " },
      { text: "mail", href: "mailto:a@b.co" },
      { text: "." },
    ]);
  });

  it("returns plain text as one run", () => {
    expect(legalInline("Plain.")).toEqual([{ text: "Plain." }]);
  });
});

describe("LEGAL_DOCS", () => {
  const SITE_PAGES = new Set(["/privacy", "/terms", "/community-guidelines", "/contact"]);

  it.each(LEGAL_DOC_IDS)("%s has unique section anchors and only working links", (id) => {
    const doc = LEGAL_DOCS[id];
    expect(doc.id).toBe(id);
    const ids = doc.sections.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const text of allText(id)) {
      for (const run of legalInline(text)) {
        if (run.href)
          expect(
            run.href.startsWith("/")
              ? SITE_PAGES.has(run.href)
              : /^(mailto:|https:)/.test(run.href),
          ).toBe(true);
        // Unbalanced markup would show raw brackets or asterisks.
        expect(run.text).not.toMatch(/\*\*|\]\(/);
      }
    }
  });

  it.each(LEGAL_DOC_IDS)("%s publishes no company legal name or postal address", (id) => {
    const text = allText(id).join("\n");
    expect(text).not.toMatch(/Pvt|Private Limited|Ltd|Ghaziabad|House No/i);
  });

  it("builds share links on the public site", () => {
    expect(legalUrl(LEGAL_DOCS.privacy, "health-apps")).toBe(
      "https://www.fitr8.com/privacy#health-apps",
    );
  });
});

describe("inAppLegalDoc", () => {
  const textOf = (d: ReturnType<typeof inAppLegalDoc>) =>
    [
      d.intro,
      ...d.summary,
      ...d.sections.flatMap((s) => [s.title, ...s.blocks.flatMap(texts)]),
    ].join("\n");

  it("never tells app users where Premium is sold (store rules)", () => {
    const terms = inAppLegalDoc(LEGAL_DOCS.terms);
    expect(textOf(terms)).not.toMatch(/fitr8\.com\/premium|Razorpay/i);
    expect(terms.sections.find((s) => s.id === "premium")?.blocks.length).toBeGreaterThan(0);
    // The website keeps the full buying terms.
    expect(allText("terms").join("\n")).toMatch(/fitr8\.com\/premium/);
  });

  it("no page in the app says Premium is sold on the website", () => {
    for (const id of LEGAL_DOC_IDS) {
      expect(textOf(inAppLegalDoc(LEGAL_DOCS[id]))).not.toMatch(
        /fitr8\.com\/premium|(Premium|payments?|prices?)[^.]*\b(on|at) (our|the) website/i,
      );
    }
  });

  it("the in-app Privacy Policy names no payment provider or payment method", () => {
    const privacy = textOf(inAppLegalDoc(LEGAL_DOCS.privacy));
    expect(privacy).not.toMatch(/Razorpay|UPI AutoPay|If you buy/i);
    expect(privacy).toMatch(/Payment provider/);
    // The website keeps the full disclosure.
    expect(allText("privacy").join("\n")).toMatch(/Razorpay/);
  });

  it("leaves the other pages as they are", () => {
    expect(inAppLegalDoc(LEGAL_DOCS["community-guidelines"])).toBe(
      LEGAL_DOCS["community-guidelines"],
    );
  });
});
