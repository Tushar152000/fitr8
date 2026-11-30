import { LEGAL_DOCS } from "@fitr8/contracts";
import type { Metadata } from "next";
import { LegalDocPage } from "../_components/legal-doc";

const doc = LEGAL_DOCS["community-guidelines"];

export const metadata: Metadata = {
  title: `${doc.title} | FITR8`,
  description: doc.description,
  alternates: { canonical: doc.path },
};

/** /community-guidelines: the shared text in @fitr8/contracts `legal.ts` (the app shows the same). */
export default function CommunityGuidelinesPage() {
  return <LegalDocPage doc={doc} />;
}
