import { LEGAL_DOCS } from "@fitr8/contracts";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { AnalyticsChoice } from "@/components/analytics";
import { LegalDocPage } from "../_components/legal-doc";

const doc = LEGAL_DOCS.privacy;

export const metadata: Metadata = pageMeta({
  title: `${doc.title} | FITR8`,
  description: doc.description,
  path: doc.path,
});

/**
 * /privacy: the shared text in @fitr8/contracts `legal.ts` (the app shows the same), plus the
 * website's analytics on/off choice under "Who we share it with". Linked from the footer, sign-in,
 * onboarding, the paywall and Settings → Privacy & data.
 */
export default function PrivacyPage() {
  return <LegalDocPage doc={doc} extras={{ sharing: <AnalyticsChoice /> }} />;
}
