import { LEGAL_DOCS } from "@fitr8/contracts";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { LegalDocPage } from "../_components/legal-doc";

const doc = LEGAL_DOCS.terms;

export const metadata: Metadata = pageMeta({
  title: `${doc.title} | FITR8`,
  description: doc.description,
  path: doc.path,
});

/** /terms: the shared text in @fitr8/contracts `legal.ts` (the app shows the same). */
export default function TermsPage() {
  return <LegalDocPage doc={doc} />;
}
