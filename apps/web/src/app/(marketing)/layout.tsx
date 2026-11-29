import { marketingFontVars } from "@/lib/fitr8-fonts";
import { SupportChat } from "./_components/support-chat";

/**
 * Public FITR8 marketing pages: full-width, no session required. Design: docs/WEBSITE.md.
 * `site-dark` (globals.css) gives every page the new dark theme (2026-11-30).
 */
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className={`${marketingFontVars} site-dark min-h-dvh bg-black font-jakarta text-white antialiased`}
    >
      {children}
      <SupportChat />
    </div>
  );
}
