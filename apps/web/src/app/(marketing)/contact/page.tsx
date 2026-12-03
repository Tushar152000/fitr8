import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { ContactSection } from "../_components/contact-section";
import { SiteFooter } from "../_components/site-footer";
import { GlassNav } from "../_components/glass-nav";

export const metadata: Metadata = pageMeta({
  title: "Contact us | FITR8",
  description: "Send the FITR8 team a message, or email us directly.",
  path: "/contact",
});

/**
 * /contact: the contact form (POST /api/contact) and email. Linked from the header and footer.
 * Static: `?message=…` is read by the form in the browser.
 */
export default function ContactPage() {
  return (
    <>
      <GlassNav />
      {/* Dark like the landing's contact block; top padding clears the fixed glass nav. */}
      <main className="bg-black pt-16 sm:pt-20">
        <ContactSection prefill />
      </main>
      <SiteFooter />
    </>
  );
}
