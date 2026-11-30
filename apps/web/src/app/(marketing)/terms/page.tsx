import { LEGAL_DOCS } from "@fitr8/contracts";
import type { Metadata } from "next";
import { LegalDocPage } from "../_components/legal-doc";

const doc = LEGAL_DOCS.terms;

export const metadata: Metadata = {
  title: `${doc.title} | FITR8`,
  description: doc.description,
  alternates: { canonical: doc.path },
};

/** /terms: the shared text in @fitr8/contracts `legal.ts` (the app shows the same). */
export default function TermsPage() {
  return <LegalDocPage doc={doc} />;
}
