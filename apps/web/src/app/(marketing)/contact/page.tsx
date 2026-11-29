import type { Metadata } from "next";
import { ContactSection } from "../_components/contact-section";
import { SiteFooter } from "../_components/site-footer";
import { GlassNav } from "../_components/glass-nav";

export const metadata: Metadata = {
  title: "Contact us | FITR8",
  description: "Send the FITR8 team a message, or email us directly.",
};

/** /contact: the contact form (POST /api/contact) and address. Linked from the header and footer. */
export default async function ContactPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string | string[] }>;
}) {
  // /contact?message=… (the help chat's "Talk to the team") fills the message box.
  const { message } = await searchParams;
  const initialMessage = typeof message === "string" ? message : "";
  return (
    <>
      <GlassNav />
      {/* Dark like the landing's contact block; top padding clears the fixed glass nav. */}
      <main className="bg-black pt-16 sm:pt-20">
        <ContactSection initialMessage={initialMessage} />
      </main>
      <SiteFooter />
    </>
  );
}
