import type { Viewport } from "next";
import { marketingFontVars } from "@/lib/fitr8-fonts";
import { LoginDialog } from "@/components/login/login-dialog";
import { SupportChat } from "./_components/support-chat";

/** The dark site: a black browser bar to match (the root's light one is for the app screens). */
export const viewport: Viewport = { themeColor: "#000000" };

/**
 * Public FITR8 marketing pages: full-width, no session required. Design: docs/WEBSITE.md.
 * `site-dark` (globals.css) gives every page the new dark theme (2026-11-30). `LoginDialog`: the
 * login popup the nav's "Log in" opens (2026-12-02).
 */
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className={`${marketingFontVars} site-dark min-h-dvh bg-black font-jakarta text-white antialiased`}
    >
      {children}
      <SupportChat />
      <LoginDialog />
    </div>
  );
}
